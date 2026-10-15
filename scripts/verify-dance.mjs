import assert from 'node:assert/strict'
import { build } from 'esbuild'

const danceModule = await import(await bundleEntry('src/engines/DanceEngine.ts'))
const rhythmConfig = await import(await bundleEntry('src/config/rhythmPercussion.ts'))
const rhythmModule = await import(await bundleEntry('src/engines/RhythmPercussionEngine.ts'))


assert.equal(rhythmConfig.DEFAULT_RHYTHM_PERCUSSION_SETTINGS.bpm, 120)
assert.equal(rhythmConfig.DEFAULT_RHYTHM_PERCUSSION_SETTINGS.maxQueuedHits, 4)
assert.equal(rhythmConfig.DEFAULT_RHYTHM_PERCUSSION_SETTINGS.deadZoneSteps, 0.8)
assert.equal(rhythmConfig.DEFAULT_RHYTHM_PERCUSSION_SETTINGS.aProbabilityMultiplier, 2)
assert.equal(rhythmModule.RHYTHM_NOTE_GATE_MS, 120)
const defaultRhythmInstruments = rhythmConfig.DEFAULT_RHYTHM_PERCUSSION_SETTINGS.instruments
assert.equal(defaultRhythmInstruments.length, 15)
assert.deepEqual(defaultRhythmInstruments.map(({ channel }) => channel), Array(15).fill(13))
assert.deepEqual(defaultRhythmInstruments.map(({ pitch }) => pitch), Array.from({ length: 15 }, (_, index) => 36 + index))
assert.deepEqual(
  Object.fromEntries(defaultRhythmInstruments.map(({ name, steps }) => [name, steps.join('')])),
  {
    Kick: 'ABBBABBBABBBABBBABBBABBBABBBABBB',
    Snare: 'CCCBABCBBBCBABCCCCCBABCBBBCBABCC',
    Clap: 'CCCBABCCBCCBABCCCCCBABCCBCCBABCC',
    'Closed Hi-Hat': 'ABABABABABABABABABABABABABABABAB',
    'Open Hi-Hat': 'CCABCCABCCABCCABCCABCCABCCABCCAB',
    Ride: 'ABABABABABABABABABABABABABABABAB',
    Crash: 'ACCCBCCCBCCCBCCCACCCBCCCBCCCBCCC',
    Rim: 'CCBCACBCBCBCACBCCCBCACBCBCBCACBC',
    'High Tom': 'CBBACBBACBBACBBACBBACBBACBBACBBA',
    'Mid Tom': 'CCBBCCBACCBACBBACCBBCCBACCBACBBA',
    'Low Tom': 'CCCBCCCBCCCABBBACCCBCCCBCCCABBBA',
    Shaker: 'ABABABABABABABABABABABABABABABAB',
    Tambourine: 'CCBCACBCCCBCACBCCCBCACBCCCBCACBC',
    Cowbell: 'ABABABABABABABABABABABABABABABAB',
    'Conga/Bongo': 'BBAABBAABBAABBAABBAABBAABBAABBAA',
  },
)
const rhythmProbabilitySettings = structuredClone(rhythmConfig.DEFAULT_RHYTHM_PERCUSSION_SETTINGS)
rhythmProbabilitySettings.instruments[0].steps[0] = 'A'
rhythmProbabilitySettings.instruments[1].steps[0] = 'B'
rhythmProbabilitySettings.instruments.slice(2).forEach((instrument) => { instrument.steps[0] = 'C' })
const firstStepDistribution = rhythmModule.buildRhythmProbabilityCache(rhythmProbabilitySettings)[0]
assert.deepEqual(firstStepDistribution.map(({ instrument }) => instrument.pitch), [36, 37])
assert.ok(firstStepDistribution[0].weight > firstStepDistribution[1].weight)
assert.ok(Math.abs(firstStepDistribution.reduce((sum, entry) => sum + entry.weight, 0) - 1) < 1e-9)


const chineseMidi = makeMidiRecorder()
const dance = new danceModule.DanceEngine()
assert.equal(danceModule.CHINESE_DANCE_VELOCITY_SCALE, 0.85)
assert.equal(danceModule.attenuateChineseDanceVelocity(60), 51)
for (let frame = 1; frame <= 12; frame += 1) dance.process(makeFrame(frame * 16, makePose()), chineseMidi.context)
const movingPose = makePose()
movingPose[16].x = 0.9
dance.process(makeFrame(13 * 16, movingPose), chineseMidi.context)
const chineseGenerated = chineseMidi.events.filter((event) => event.type === 'noteOn')
assert.deepEqual(chineseGenerated.slice(0, 1).map((event) => [event.channel, event.note]), [[0, 29]])
assert.deepEqual(chineseGenerated.slice(1).map((event) => event.channel), [11, 0])
assert.ok(chineseGenerated.slice(1).every((event) => event.velocity === 51))
assert.ok(chineseGenerated.find((event) => event.channel === 0 && event.note >= 72))
dance.reset(chineseMidi.context)
assert.ok(chineseMidi.events.some((event) => event.type === 'noteOn' && event.channel === 0 && event.note === 24))

const modernMidi = makeMidiRecorder()
const modernDance = new danceModule.DanceEngine()
modernDance.style = 'modern'
for (let frame = 1; frame <= 12; frame += 1) modernDance.process(makeFrame(frame * 16, makePose()), modernMidi.context)
modernDance.process(makeFrame(13 * 16, movingPose), modernMidi.context)
const modernGenerated = modernMidi.events.filter((event) => event.type === 'noteOn')
assert.deepEqual(modernGenerated.map((event) => event.channel), [7])
assert.ok(modernMidi.events.some((event) => event.type === 'cc' && event.channel === 0 && event.controller === 103))
modernDance.reset(modernMidi.context)
assert.equal(modernMidi.events.filter((event) => event.type === 'cc' && event.channel === 0 && event.controller === 103).length, 2)

const modernToChineseMidi = makeMidiRecorder()
const modernToChineseDance = new danceModule.DanceEngine()
modernToChineseDance.style = 'modern'
for (let frame = 1; frame <= 12; frame += 1) modernToChineseDance.process(makeFrame(frame * 16, makePose()), modernToChineseMidi.context)
modernToChineseDance.process(makeFrame(13 * 16, movingPose), modernToChineseMidi.context)
modernToChineseDance.style = 'chinese'
modernToChineseDance.process(makeFrame(14 * 16, makePose()), modernToChineseMidi.context)
assert.equal(modernToChineseMidi.events.filter((event) => event.type === 'cc' && event.controller === 103).length, 2)
assert.ok(modernToChineseMidi.events.some((event) => event.type === 'noteOn' && event.note === 29))

const switchedMidi = makeMidiRecorder()
const switchedDance = new danceModule.DanceEngine()
switchedDance.process(makeFrame(16, makePose()), switchedMidi.context)
switchedDance.style = 'modern'
switchedDance.process(makeFrame(32, makePose()), switchedMidi.context)
assert.deepEqual(
  switchedMidi.events.filter((event) => event.type === 'noteOn').map((event) => event.note),
  [29, 24],
)

const tunedMidi = makeMidiRecorder()
const tunedDance = new danceModule.DanceEngine()
tunedDance.style = 'modern'
tunedDance.settings = {
  ...tunedDance.settings,
  movementThreshold: 1,
  noteRestFrames: 0,
  movementBufferLength: 12,
  melodyVelocity: 77,
  noteLambda: 0.24,
}
tunedDance.process(makeFrame(16, makePose()), tunedMidi.context)
tunedDance.process(makeFrame(32, movingPose), tunedMidi.context)
assert.equal(tunedMidi.events.find((event) => event.type === 'noteOn')?.velocity, 77)
assert.equal(tunedDance.settings.noteLambda, 0.24)


console.log('Dance voices, transitions, velocity, parameters and rhythm probability rules passed.')
async function bundleEntry(entryPoint) {
  const result = await build({ entryPoints: [entryPoint], bundle: true, format: 'esm', platform: 'node', write: false })
  return `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`
}

function makePose() {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }))
}

function makeFrame(timestamp, pose, hands = []) {
  return { timestamp, hands, pose, inferenceFps: 60, inferenceMs: 4 }
}

function makeMidiRecorder() {
  const events = []
  const midi = {
    noteOn(channel, note, velocity, label) { events.push({ type: 'noteOn', channel, note, velocity, label }) },
    noteOff(channel, note, label) { events.push({ type: 'noteOff', channel, note, label }) },
    triggerNote(channel, note, velocity, duration, label) { events.push({ type: 'triggerNote', channel, note, velocity, duration, label }) },
    triggerCc(channel, controller, value, label) { events.push({ type: 'cc', channel, controller, value, label }) },
    stopAudio(label) { this.triggerCc(0, 103, 127, label) },
  }
  return { events, context: { midi, emitPulse() {} } }
}
