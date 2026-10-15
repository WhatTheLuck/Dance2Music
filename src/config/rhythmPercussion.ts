import { DRUM_SAMPLES } from './drumkit'

export type RhythmLimbId = 'leftHand' | 'rightHand' | 'leftFoot' | 'rightFoot'
export type RhythmDetectionTarget = 'position' | 'speed' | 'acceleration'
export type RhythmThresholdDirection = 'above' | 'below'
export type RhythmStepState = 'A' | 'B' | 'C'

export interface RhythmInstrumentRule {
  id: string
  name: string
  channel: number
  pitch: number
  probabilityFactor: number
  steps: RhythmStepState[]
}

export interface RhythmPercussionSettings {
  kitVersion: 'planet-v1'
  visibleLimbs: Record<RhythmLimbId, boolean>
  historyMs: number
  smoothingSamples: number
  speedFullScale: number
  accelerationFullScale: number
  peakEnabled: boolean
  peakTarget: RhythmDetectionTarget
  peakProminence: number
  peakMinHeight: number
  peakDistanceMs: number
  peakWindowSamples: number
  thresholdEnabled: boolean
  thresholdTarget: RhythmDetectionTarget
  thresholdValue: number
  thresholdDirection: RhythmThresholdDirection
  thresholdHysteresis: number
  thresholdCooldownMs: number
  velocityMin: number
  velocityMax: number
  bpm: number
  maxQueuedHits: number
  deadZoneSteps: number
  aProbabilityMultiplier: number
  instruments: RhythmInstrumentRule[]
}

export const RHYTHM_STEP_COUNT = 32

const DEFAULT_RHYTHM_INSTRUMENTS = [
  { name: 'Kick', a: [1, 5, 9, 13, 17, 21, 25, 29], b: [2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15, 16, 18, 19, 20, 22, 23, 24, 26, 27, 28, 30, 31, 32], c: [] },
  { name: 'Snare', a: [5, 13, 21, 29], b: [4, 6, 8, 9, 10, 12, 14, 20, 22, 24, 25, 26, 28, 30], c: [1, 2, 3, 7, 11, 15, 16, 17, 18, 19, 23, 27, 31, 32] },
  { name: 'Clap', a: [5, 13, 21, 29], b: [4, 6, 9, 12, 14, 20, 22, 25, 28, 30], c: [1, 2, 3, 7, 8, 10, 11, 15, 16, 17, 18, 19, 23, 24, 26, 27, 31, 32] },
  { name: 'Closed Hi-Hat', a: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31], b: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32], c: [] },
  { name: 'Open Hi-Hat', a: [3, 7, 11, 15, 19, 23, 27, 31], b: [4, 8, 12, 16, 20, 24, 28, 32], c: [1, 2, 5, 6, 9, 10, 13, 14, 17, 18, 21, 22, 25, 26, 29, 30] },
  { name: 'Ride', a: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31], b: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32], c: [] },
  { name: 'Crash', a: [1, 17], b: [5, 9, 13, 21, 25, 29], c: [2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15, 16, 18, 19, 20, 22, 23, 24, 26, 27, 28, 30, 31, 32] },
  { name: 'Rim', a: [5, 13, 21, 29], b: [3, 7, 9, 11, 15, 19, 23, 25, 27, 31], c: [1, 2, 4, 6, 8, 10, 12, 14, 16, 17, 18, 20, 22, 24, 26, 28, 30, 32] },
  { name: 'High Tom', a: [4, 8, 12, 16, 20, 24, 28, 32], b: [2, 3, 6, 7, 10, 11, 14, 15, 18, 19, 22, 23, 26, 27, 30, 31], c: [1, 5, 9, 13, 17, 21, 25, 29] },
  { name: 'Mid Tom', a: [8, 12, 16, 24, 28, 32], b: [3, 4, 7, 11, 14, 15, 19, 20, 23, 27, 30, 31], c: [1, 2, 5, 6, 9, 10, 13, 17, 18, 21, 22, 25, 26, 29] },
  { name: 'Low Tom', a: [12, 16, 28, 32], b: [4, 8, 13, 14, 15, 20, 24, 29, 30, 31], c: [1, 2, 3, 5, 6, 7, 9, 10, 11, 17, 18, 19, 21, 22, 23, 25, 26, 27] },
  { name: 'Shaker', a: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31], b: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32], c: [] },
  { name: 'Tambourine', a: [5, 13, 21, 29], b: [3, 7, 11, 15, 19, 23, 27, 31], c: [1, 2, 4, 6, 8, 9, 10, 12, 14, 16, 17, 18, 20, 22, 24, 25, 26, 28, 30, 32] },
  { name: 'Cowbell', a: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31], b: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32], c: [] },
  { name: 'Conga/Bongo', a: [3, 4, 7, 8, 11, 12, 15, 16, 19, 20, 23, 24, 27, 28, 31, 32], b: [1, 2, 5, 6, 9, 10, 13, 14, 17, 18, 21, 22, 25, 26, 29, 30], c: [] },
] as const

export function createDefaultRhythmInstruments(): RhythmInstrumentRule[] {
  return DRUM_SAMPLES.map((sample) => {
    const { a, b, c } = DEFAULT_RHYTHM_INSTRUMENTS[sample.pattern]
    return {
      id: `rhythm-${sample.pitch}`,
      name: sample.name,
      channel: 13,
      pitch: sample.pitch,
      probabilityFactor: [36, 38, 40, 42, 46].includes(sample.pitch) ? 5 : 1,
      steps: createRhythmSteps(sample.name, a, b, c),
    }
  })
}

function createRhythmSteps(name: string, a: readonly number[], b: readonly number[], c: readonly number[]): RhythmStepState[] {
  const states = new Map<number, RhythmStepState>()
  ;([['A', a], ['B', b], ['C', c]] as const).forEach(([state, steps]) => {
    steps.forEach((step) => {
      if (!Number.isInteger(step) || step < 1 || step > RHYTHM_STEP_COUNT || states.has(step)) {
        throw new Error(`${name} has an invalid or repeated rhythm step: ${step}`)
      }
      states.set(step, state)
    })
  })
  if (states.size !== RHYTHM_STEP_COUNT) throw new Error(`${name} must define all ${RHYTHM_STEP_COUNT} rhythm steps`)
  return Array.from({ length: RHYTHM_STEP_COUNT }, (_, index) => states.get(index + 1)!)
}

export const RHYTHM_LIMBS = [
  { id: 'leftHand', landmark: 15, label: '左手', shortLabel: 'LH', color: '#55d6ff', note: 38, voice: '军鼓' },
  { id: 'rightHand', landmark: 16, label: '右手', shortLabel: 'RH', color: '#ffb45f', note: 42, voice: '闭镲' },
  { id: 'leftFoot', landmark: 27, label: '左足', shortLabel: 'LF', color: '#df83ff', note: 41, voice: '通鼓' },
  { id: 'rightFoot', landmark: 28, label: '右足', shortLabel: 'RF', color: '#b8ff27', note: 36, voice: '底鼓' },
] as const satisfies ReadonlyArray<{
  id: RhythmLimbId
  landmark: number
  label: string
  shortLabel: string
  color: string
  note: number
  voice: string
}>

export const DEFAULT_RHYTHM_PERCUSSION_SETTINGS: RhythmPercussionSettings = {
  kitVersion: 'planet-v1',
  visibleLimbs: {
    leftHand: true,
    rightHand: true,
    leftFoot: true,
    rightFoot: true,
  },
  historyMs: 5000,
  smoothingSamples: 3,
  speedFullScale: 3.2,
  accelerationFullScale: 24,
  peakEnabled: true,
  peakTarget: 'speed',
  peakProminence: 0.12,
  peakMinHeight: 0.3,
  peakDistanceMs: 260,
  peakWindowSamples: 7,
  thresholdEnabled: false,
  thresholdTarget: 'acceleration',
  thresholdValue: 0.58,
  thresholdDirection: 'above',
  thresholdHysteresis: 0.08,
  thresholdCooldownMs: 260,
  velocityMin: 60,
  velocityMax: 127,
  bpm: 120,
  maxQueuedHits: 4,
  deadZoneSteps: 0.8,
  aProbabilityMultiplier: 2,
  instruments: createDefaultRhythmInstruments(),
}

const NUMBER_RANGES = {
  historyMs: [1500, 12000],
  smoothingSamples: [1, 12],
  speedFullScale: [0.4, 8],
  accelerationFullScale: [2, 80],
  peakProminence: [0.01, 0.8],
  peakMinHeight: [0.02, 1],
  peakDistanceMs: [60, 2000],
  peakWindowSamples: [3, 31],
  thresholdValue: [0.01, 0.99],
  thresholdHysteresis: [0, 0.4],
  thresholdCooldownMs: [60, 2000],
  velocityMin: [1, 126],
  velocityMax: [2, 127],
  bpm: [40, 240],
  maxQueuedHits: [1, 16],
  deadZoneSteps: [0, 1],
  aProbabilityMultiplier: [1, 5],
} as const satisfies Record<Exclude<keyof RhythmPercussionSettings, 'kitVersion' | 'visibleLimbs' | 'peakEnabled' | 'peakTarget' | 'thresholdEnabled' | 'thresholdTarget' | 'thresholdDirection' | 'instruments'>, readonly [number, number]>

export function isRhythmPercussionSettings(value: unknown): value is RhythmPercussionSettings {
  if (!isRecord(value) || value.kitVersion !== 'planet-v1') return false
  const visibleLimbs = value.visibleLimbs
  if (!isRecord(visibleLimbs)) return false
  if (!RHYTHM_LIMBS.every(({ id }) => typeof visibleLimbs[id] === 'boolean')) return false
  if (!Object.entries(NUMBER_RANGES).every(([key, [min, max]]) => numberInRange(value[key], min, max))) return false
  if (typeof value.peakEnabled !== 'boolean' || typeof value.thresholdEnabled !== 'boolean') return false
  if (!isDetectionTarget(value.peakTarget) || !isDetectionTarget(value.thresholdTarget)) return false
  if (value.thresholdDirection !== 'above' && value.thresholdDirection !== 'below') return false
  if (!Array.isArray(value.instruments) || value.instruments.length !== DRUM_SAMPLES.length) return false
  return value.instruments.every((instrument) => (
    isRecord(instrument)
    && typeof instrument.id === 'string'
    && typeof instrument.name === 'string'
    && instrument.name.length > 0
    && numberInRange(instrument.channel, 1, 16)
    && Number.isInteger(instrument.pitch)
    && DRUM_SAMPLES.some(sample => sample.pitch === instrument.pitch)
    && numberInRange(instrument.probabilityFactor, 0, 10)
    && Array.isArray(instrument.steps)
    && instrument.steps.length === RHYTHM_STEP_COUNT
    && instrument.steps.every((step) => step === 'A' || step === 'B' || step === 'C')
  ))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function numberInRange(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function isDetectionTarget(value: unknown): value is RhythmDetectionTarget {
  return value === 'position' || value === 'speed' || value === 'acceleration'
}

// Upgrade the original 15-row layout by musical role, preserving tuned detection and step rules.
export function normalizeRhythmSettings(value: unknown): RhythmPercussionSettings | null {
  if (isRhythmPercussionSettings(value)) return value
  if (!isRecord(value) || value.kitVersion !== undefined || !Array.isArray(value.instruments) || value.instruments.length !== 15) return null
  const legacy = value.instruments
  const migrated = { ...value, kitVersion: 'planet-v1', instruments: DRUM_SAMPLES.map(sample => ({
    ...(isRecord(legacy[sample.pattern]) ? legacy[sample.pattern] : {}),
    id: 'rhythm-' + sample.pitch, name: sample.name, pitch: sample.pitch,
  })) }
  return isRhythmPercussionSettings(migrated) ? migrated : null
}
