import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'

const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false })
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`)
}
const { DRUM_SAMPLES } = await load('src/config/drumkit.ts')
const { DrumSampler } = await load('src/services/audio/DrumSampler.ts')
const { normalizeRhythmSettings, DEFAULT_RHYTHM_PERCUSSION_SETTINGS } = await load('src/config/rhythmPercussion.ts')
assert.deepEqual(DRUM_SAMPLES.map(sample => sample.pitch), Array.from({ length: 16 }, (_, index) => 36 + index))
assert.equal(new Set(DRUM_SAMPLES.map(sample => sample.fileName)).size, 16)
const pcmFiles = new Map()
for (const sample of DRUM_SAMPLES) {
  const bytes = await readFile(`drumkit/${sample.fileName}`)
  assert.equal(bytes.subarray(0, 4).toString(), 'RIFF')
  assert.equal(bytes.subarray(8, 12).toString(), 'WAVE')
  assert.ok(bytes.length > 1000)
  pcmFiles.set(sample.url, bytes)
}
const sources = []
const param = () => ({ value: 1, setTargetAtTime(value) { this.value = value }, cancelScheduledValues() {}, setValueAtTime(value) { this.value = value }, linearRampToValueAtTime(value) { this.value = value } })
const node = () => ({ connect(target) { return target }, disconnect() {} })
let contextCount = 0
let fetchCount = 0
let failOnce = false
globalThis.AudioContext = class {
  state = 'suspended'
  currentTime = 0
  destination = node()
  constructor() { contextCount++ }
  createGain() { return { ...node(), gain: param() } }
  createDynamicsCompressor() { return { ...node(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() } }
  createBufferSource() { const source = { ...node(), buffer: null, started: false, stopped: false, start() { this.started = true }, stop() { this.stopped = true } }; sources.push(source); return source }
  async decodeAudioData(bytes) { return { duration: 1, bytes: new Uint8Array(bytes) } }
  async resume() { this.state = 'running' }
  async close() { this.state = 'closed' }
}
globalThis.fetch = async url => {
  fetchCount++
  if (failOnce) { failOnce = false; return new Response(null, { status: 503 }) }
  return new Response(pcmFiles.get(url))
}
const sampler = new DrumSampler()
assert.equal(sampler.trigger(36, 127), false)
await Promise.all([sampler.enable(), sampler.enable()])
assert.equal(contextCount, 1)
assert.equal(fetchCount, 16)
assert.equal(sampler.snapshot.loaded, 16)
for (const sample of DRUM_SAMPLES) {
  assert.equal(sampler.trigger(sample.pitch, 100), true)
  assert.deepEqual(Buffer.from(sources.at(-1).buffer.bytes), pcmFiles.get(sample.url))
}
assert.equal(sampler.trigger(35, 100), false)
assert.equal(sampler.trigger(52, 100), false)
assert.equal(sampler.trigger(36, 0), false)
sampler.trigger(46, 100)
const openHat = sources.at(-1)
sampler.trigger(42, 100)
assert.equal(openHat.stopped, true, 'Closed hat must choke an open hat')
sampler.trigger(50, 100)
const crash = sources.at(-1)
sampler.trigger(36, 30)
assert.equal(crash.stopped, false, 'Another hit must not truncate a cymbal tail')
const previous = sources.at(-1)
sampler.setVolume(0.3)
assert.equal(sampler.snapshot.volume, 0.3)
sampler.setEnabled(false)
assert.equal(previous.stopped, true)
assert.equal(sampler.trigger(36, 100), false)
await sampler.enable()
assert.equal(fetchCount, 16, 'Unmute must reuse decoded buffers')
sampler.dispose()
assert.equal(sampler.trigger(36, 100), false)
const retry = new DrumSampler()
failOnce = true
await assert.rejects(retry.enable())
assert.equal(retry.snapshot.state, 'error')
await retry.enable()
assert.equal(retry.snapshot.state, 'ready')
assert.equal(retry.snapshot.loaded, 16)
retry.dispose()
const legacy = { ...structuredClone(DEFAULT_RHYTHM_PERCUSSION_SETTINGS), peakMinHeight: 0.07 }
delete legacy.kitVersion
legacy.instruments = legacy.instruments.slice(0, 15)
const migrated = normalizeRhythmSettings(legacy)
assert.equal(migrated.instruments.length, 16)
assert.equal(migrated.peakMinHeight, 0.07)
assert.equal(normalizeRhythmSettings({ ...legacy, instruments: [] }), null)
console.log('16 WAV mappings, loading/retry, one-shot tails, hat choke, mute, buffer reuse and settings migration passed.')
