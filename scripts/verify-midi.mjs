import assert from 'node:assert/strict'
import { build } from 'esbuild'

const result = await build({ entryPoints: ['src/services/midi/MidiService.ts'], bundle: true, format: 'esm', platform: 'node', write: false })
const { MidiService } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`)
globalThis.window = { isSecureContext: true, setTimeout, clearTimeout }
const sent = []
const output = { id: 'test', name: 'Dance2Music test output', state: 'connected', async open() {}, async close() {}, send(bytes) { sent.push(bytes) } }
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { async requestMIDIAccess() { return { outputs: new Map([[output.id, output]]), addEventListener() {} } } } })
const midi = new MidiService()
midi.setHardwareOutputEnabled(true)
assert.equal(await midi.connect(), true)
sent.length = 0
const events = []
midi.subscribe(signal => events.push(signal))
midi.recorder.start()
midi.pianoRoll.start()
for (const [channel, pitch] of [[0, 72], [9, 36], [11, 45], [7, 48], [12, 36]]) {
  midi.noteOn(channel, pitch, 90)
  midi.noteOff(channel, pitch)
}
assert.equal(events.filter(event => event.type === 'noteOn').length, 5)
const beforeInvalid = events.length
for (const [channel, pitch] of [[0, 60], [7, 80], [3, 60], [15, 60]]) midi.noteOn(channel, pitch, 90)
assert.equal(events.length, beforeInvalid, 'Removed instrument routes and out-of-range notes must be blocked')
midi.setSendingEnabled(false)
const mutedCount = sent.length
midi.noteOn(7, 60, 95)
midi.noteOff(7, 60)
assert.equal(sent.length, mutedCount, 'Mute must suppress only physical output')
assert.ok(midi.recorder.snapshot().notes.some(note => note.channel === 7 && note.note === 60))
assert.ok(midi.pianoRoll.snapshot().notes.some(note => note.channel === 7 && note.note === 60))
midi.setSendingEnabled(true)
midi.triggerConfiguredNote(15, 100, 80, 10)
await new Promise(resolve => setTimeout(resolve, 25))
assert.ok(sent.some(bytes => bytes[0] === 0x9f && bytes[1] === 100))
assert.ok(sent.some(bytes => bytes[0] === 0x8f && bytes[1] === 100), 'Custom rhythm mapping must receive a delayed note off')
const beforeBadConfig = events.length
midi.triggerConfiguredNote(16, 100, 80)
midi.triggerConfiguredNote(12, 128, 80)
assert.equal(events.length, beforeBadConfig)
midi.triggerConfiguredNote(12, 36, 80, 500)
await midi.disconnect()
assert.equal(midi.connected, false)
assert.ok(sent.some(bytes => bytes[0] === 0xbc && bytes[1] === 123), 'Disconnect must release pending notes')
const take = midi.recorder.stop()
assert.ok(take.noteCount >= 7)
const bytes = midi.recorder.toMidi().toArray()
assert.ok(bytes.length > 20)
assert.equal(Buffer.from(bytes).subarray(0, 4).toString(), 'MThd')
console.log('Dance MIDI routes, custom rhythm mapping, mute capture, MIDI serialization and disconnect cleanup passed.')
