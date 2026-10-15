import {
  DEFAULT_RHYTHM_PERCUSSION_SETTINGS,
  RHYTHM_LIMBS,
  RHYTHM_STEP_COUNT,
  type RhythmInstrumentRule,
  type RhythmDetectionTarget,
  type RhythmLimbId,
  type RhythmPercussionSettings,
} from '../config/rhythmPercussion'
import { landmarkPoint } from '../lib/math'
import type { StagePoint } from '../types/performance'
import type { EngineContext, PerformanceEngine } from './types'

export interface RhythmMotionSample {
  timestamp: number
  point: StagePoint
  position: number
  speed: number
  acceleration: number
}

export interface RhythmDetectionMarker {
  timestamp: number
  limb: RhythmLimbId
  detector: 'peak' | 'threshold'
  target: RhythmDetectionTarget
  value: number
}

export interface RhythmHit {
  timestamp: number
  limb: RhythmLimbId
  point: StagePoint
  strength: number
  detector: 'peak' | 'threshold' | 'both'
}

export interface RhythmPercussionVisualState {
  samples: Record<RhythmLimbId, RhythmMotionSample[]>
  markers: RhythmDetectionMarker[]
  hits: RhythmHit[]
}

interface RawMotionState {
  timestamp: number
  point: StagePoint
  speed: number
  smoothedPosition: number[]
  smoothedSpeed: number[]
  smoothedAcceleration: number[]
}

export const RHYTHM_NOTE_GATE_MS = 120
export const RHYTHM_STEP_FLASH_MS = 420

export interface WeightedInstrument {
  instrument: RhythmInstrumentRule
  weight: number
}

const EMPTY_SAMPLES = (): Record<RhythmLimbId, RhythmMotionSample[]> => ({
  leftHand: [],
  rightHand: [],
  leftFoot: [],
  rightFoot: [],
})

export class RhythmPercussionEngine implements PerformanceEngine {
  settings: RhythmPercussionSettings = structuredClone(DEFAULT_RHYTHM_PERCUSSION_SETTINGS)
  visualState: RhythmPercussionVisualState = { samples: EMPTY_SAMPLES(), markers: [], hits: [] }
  private rawState = new Map<RhythmLimbId, RawMotionState>()
  private lastPeakAt = new Map<RhythmLimbId, number>()
  private lastThresholdAt = new Map<RhythmLimbId, number>()
  private thresholdArmed = new Map<RhythmLimbId, boolean>()
  private lastTriggeredAt = new Map<RhythmLimbId, number>()
  private lastHit = '等待动作'
  private hitCount = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private context: EngineContext | null = null
  private nextStepAt = 0
  private currentStep = -1
  private lastPlayedStep = -1
  private lastPlayedInstrumentIds: string[] = []
  private lastPlayedAt = -Infinity
  private queuedHits = 0
  private queuedStrength = 0
  private probabilitySettings: RhythmPercussionSettings | null = null
  private probabilityCache: WeightedInstrument[][] = []

  activate(context: EngineContext) {
    if (this.timer) return
    this.context = context
    this.currentStep = -1
    this.lastPlayedStep = -1
    this.lastPlayedInstrumentIds = []
    this.lastPlayedAt = -Infinity
    this.queuedHits = 0
    this.queuedStrength = 0
    this.nextStepAt = performance.now() + this.stepDurationMs()
    this.scheduleNextStep()
  }

  process(frame: Parameters<PerformanceEngine['process']>[0], context: EngineContext) {
    const now = frame.timestamp
    this.prune(now)
    if (!this.timer) this.activate(context)
    if (!frame.pose) return this.metrics()

    RHYTHM_LIMBS.forEach((limb) => {
      const landmark = frame.pose?.[limb.landmark]
      if (!landmark || (landmark.visibility ?? 1) < 0.45) return
      const point = landmarkPoint(landmark)
      const previous = this.rawState.get(limb.id)
      const dt = previous ? Math.max(1 / 120, Math.min(0.2, (now - previous.timestamp) / 1000)) : 1 / 30
      const rawSpeed = previous ? Math.hypot(point.x - previous.point.x, point.y - previous.point.y) / dt : 0
      const rawAcceleration = previous ? Math.abs(rawSpeed - previous.speed) / dt : 0
      const positionBuffer = [...(previous?.smoothedPosition ?? []), clamp01(point.y)].slice(-this.settings.smoothingSamples)
      const speedBuffer = [...(previous?.smoothedSpeed ?? []), clamp01(rawSpeed / this.settings.speedFullScale)].slice(-this.settings.smoothingSamples)
      const accelerationBuffer = [...(previous?.smoothedAcceleration ?? []), clamp01(rawAcceleration / this.settings.accelerationFullScale)].slice(-this.settings.smoothingSamples)
      const sample: RhythmMotionSample = {
        timestamp: now,
        point,
        position: average(positionBuffer),
        speed: average(speedBuffer),
        acceleration: average(accelerationBuffer),
      }
      this.rawState.set(limb.id, {
        timestamp: now,
        point,
        speed: rawSpeed,
        smoothedPosition: positionBuffer,
        smoothedSpeed: speedBuffer,
        smoothedAcceleration: accelerationBuffer,
      })
      this.visualState.samples[limb.id].push(sample)

      const detectors: Array<'peak' | 'threshold'> = []
      if (this.settings.peakEnabled && this.detectPeak(limb.id, this.settings.peakTarget, now)) detectors.push('peak')
      else if (this.settings.thresholdEnabled && this.detectThreshold(limb.id, sample, now)) detectors.push('threshold')
      if (detectors.length) this.queueTrigger(limb, sample, detectors, context)
    })

    return this.metrics()
  }

  reset() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.context = null
    this.visualState = { samples: EMPTY_SAMPLES(), markers: [], hits: [] }
    this.rawState.clear()
    this.lastPeakAt.clear()
    this.lastThresholdAt.clear()
    this.thresholdArmed.clear()
    this.lastTriggeredAt.clear()
    this.lastHit = '等待动作'
    this.hitCount = 0
    this.nextStepAt = 0
    this.currentStep = -1
    this.queuedHits = 0
    this.queuedStrength = 0
  }

  private detectPeak(limb: RhythmLimbId, target: RhythmDetectionTarget, now: number) {
    const samples = this.visualState.samples[limb]
    const windowSize = makeOdd(Math.max(3, this.settings.peakWindowSamples))
    if (samples.length < windowSize) return false
    const window = samples.slice(-windowSize)
    const centerIndex = Math.floor(window.length / 2)
    const center = window[centerIndex]
    const value = center[target]
    const left = window.slice(0, centerIndex).map((sample) => sample[target])
    const right = window.slice(centerIndex + 1).map((sample) => sample[target])
    const isLocalMaximum = left.every((candidate) => value > candidate) && right.every((candidate) => value >= candidate)
    const prominence = value - Math.max(Math.min(...left), Math.min(...right))
    const farEnough = center.timestamp - (this.lastPeakAt.get(limb) ?? -Infinity) >= this.settings.peakDistanceMs
    if (!isLocalMaximum || value < this.settings.peakMinHeight || prominence < this.settings.peakProminence || !farEnough) return false
    this.lastPeakAt.set(limb, center.timestamp)
    this.visualState.markers.push({ timestamp: center.timestamp, limb, detector: 'peak', target, value })
    return now - center.timestamp <= this.settings.historyMs
  }

  private detectThreshold(limb: RhythmLimbId, sample: RhythmMotionSample, now: number) {
    const value = sample[this.settings.thresholdTarget]
    const direction = this.settings.thresholdDirection
    const threshold = this.settings.thresholdValue
    const hysteresis = this.settings.thresholdHysteresis
    const armed = this.thresholdArmed.get(limb) ?? true
    const reset = direction === 'above' ? value <= threshold - hysteresis : value >= threshold + hysteresis
    if (reset) this.thresholdArmed.set(limb, true)
    const crossed = direction === 'above' ? value >= threshold : value <= threshold
    const cooledDown = now - (this.lastThresholdAt.get(limb) ?? -Infinity) >= this.settings.thresholdCooldownMs
    if (!armed || !crossed || !cooledDown) return false
    this.thresholdArmed.set(limb, false)
    this.lastThresholdAt.set(limb, now)
    this.visualState.markers.push({ timestamp: now, limb, detector: 'threshold', target: this.settings.thresholdTarget, value })
    return true
  }

  private queueTrigger(
    limb: typeof RHYTHM_LIMBS[number],
    sample: RhythmMotionSample,
    detectors: Array<'peak' | 'threshold'>,
    context: EngineContext,
  ) {
    const now = sample.timestamp
    if (now - (this.lastTriggeredAt.get(limb.id) ?? -Infinity) < 70) return
    this.lastTriggeredAt.set(limb.id, now)
    const target = detectors.includes('peak') ? this.settings.peakTarget : this.settings.thresholdTarget
    const strength = clamp01(sample[target])
    const detector = detectors.length === 2 ? 'both' : detectors[0]
    const duration = this.stepDurationMs()
    const stepsUntilNext = Math.max(0, this.nextStepAt - performance.now()) / duration
    // “死区”是下一 Step 前的接收窗口：0 会拒绝全部动作，1 会接收整个 Step 内的动作。
    if (stepsUntilNext >= this.settings.deadZoneSteps || this.queuedHits >= this.settings.maxQueuedHits) return
    this.queuedHits += 1
    this.queuedStrength = Math.max(this.queuedStrength, strength)
    this.lastHit = `${limb.label} · 已排入下一 Step`
    context.emitPulse({ kind: 'hit', label: this.lastHit, point: sample.point, strength })
    this.visualState.hits.push({ timestamp: now, limb: limb.id, point: sample.point, strength, detector })
  }

  private scheduleNextStep() {
    const delay = Math.max(0, this.nextStepAt - performance.now())
    this.timer = setTimeout(() => this.advanceStep(), delay)
  }

  private advanceStep() {
    this.currentStep = (this.currentStep + 1) % RHYTHM_STEP_COUNT
    const queuedHits = this.queuedHits
    const strength = this.queuedStrength
    this.queuedHits = 0
    this.queuedStrength = 0
    if (queuedHits > 0 && this.context) this.playQueuedStep(queuedHits, strength, this.context)
    this.nextStepAt += this.stepDurationMs()
    if (this.nextStepAt <= performance.now()) this.nextStepAt = performance.now() + this.stepDurationMs()
    this.scheduleNextStep()
  }

  private playQueuedStep(count: number, strength: number, context: EngineContext) {
    const candidates = [...this.getProbabilityCache()[this.currentStep]]
    const selected: RhythmInstrumentRule[] = []
    const targetCount = Math.min(count, candidates.length)
    while (selected.length < targetCount && candidates.length) {
      const total = candidates.reduce((sum, candidate) => sum + candidate.weight, 0)
      let draw = Math.random() * total
      let selectedIndex = candidates.length - 1
      for (let index = 0; index < candidates.length; index += 1) {
        draw -= candidates[index].weight
        if (draw <= 0) {
          selectedIndex = index
          break
        }
      }
      selected.push(candidates.splice(selectedIndex, 1)[0].instrument)
    }
    const velocity = Math.round(this.settings.velocityMin + strength * (this.settings.velocityMax - this.settings.velocityMin))
    selected.forEach((instrument) => {
      context.midi.triggerConfiguredNote(
        Math.max(1, Math.min(16, Math.round(instrument.channel))) - 1,
        Math.max(0, Math.min(127, Math.round(instrument.pitch))),
        velocity,
        RHYTHM_NOTE_GATE_MS,
        `Rhythm Step ${this.currentStep + 1} · ${instrument.name}`,
      )
    })
    if (selected.length) {
      this.hitCount += selected.length
      this.lastPlayedStep = this.currentStep
      this.lastPlayedInstrumentIds = selected.map((instrument) => instrument.id)
      this.lastPlayedAt = performance.now()
      this.lastHit = `${String(this.currentStep + 1).padStart(2, '0')} · ${selected.map((instrument) => instrument.name).join(' + ')}`
    } else {
      this.lastHit = `${String(this.currentStep + 1).padStart(2, '0')} · C 禁止`
    }
  }

  private getProbabilityCache() {
    if (this.probabilitySettings === this.settings && this.probabilityCache.length === RHYTHM_STEP_COUNT) return this.probabilityCache
    this.probabilitySettings = this.settings
    this.probabilityCache = buildRhythmProbabilityCache(this.settings)
    return this.probabilityCache
  }

  private stepDurationMs() {
    return 60_000 / Math.max(20, Math.min(300, this.settings.bpm)) / 4
  }

  private prune(now: number) {
    const oldest = now - this.settings.historyMs
    RHYTHM_LIMBS.forEach((limb) => {
      this.visualState.samples[limb.id] = this.visualState.samples[limb.id].filter((sample) => sample.timestamp >= oldest)
    })
    this.visualState.markers = this.visualState.markers.filter((marker) => marker.timestamp >= oldest)
    this.visualState.hits = this.visualState.hits.filter((hit) => now - hit.timestamp < 900)
  }

  private metrics() {
    const detectionMode = this.settings.peakEnabled ? '峰值' : this.settings.thresholdEnabled ? '阈值' : '关闭'
    const sequencerHit = performance.now() - this.lastPlayedAt < RHYTHM_STEP_FLASH_MS
      ? { step: this.lastPlayedStep, instrumentIds: this.lastPlayedInstrumentIds, triggeredAt: this.lastPlayedAt }
      : undefined
    return {
      primary: { label: '节奏打击', value: this.lastHit },
      secondary: { label: '节拍 / 队列', value: `${String(Math.max(0, this.currentStep + 1)).padStart(2, '0')}/32 · ${this.queuedHits}/${this.settings.maxQueuedHits}` },
      gesture: this.settings.peakEnabled || this.settings.thresholdEnabled
        ? `四肢实时分析 · ${detectionMode}检测 · ${this.hitCount} HIT`
        : '曲线监测中 · 开启峰值或阈值检测以触发打击',
      sequencerStep: this.currentStep,
      sequencerHit,
    }
  }
}

function average(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
}

function makeOdd(value: number) {
  const rounded = Math.round(value)
  return rounded % 2 === 0 ? rounded + 1 : rounded
}

export function buildRhythmProbabilityCache(settings: RhythmPercussionSettings): WeightedInstrument[][] {
  return Array.from({ length: RHYTHM_STEP_COUNT }, (_, step) => {
    const eligible = settings.instruments.filter((instrument) => instrument.steps[step] !== 'C')
    if (!eligible.length) return []
    const logits = eligible.map((instrument) => instrument.probabilityFactor * (instrument.steps[step] === 'A' ? settings.aProbabilityMultiplier : 1))
    const maxLogit = Math.max(...logits)
    const exponentials = logits.map((logit) => Math.exp(logit - maxLogit))
    const total = exponentials.reduce((sum, value) => sum + value, 0)
    return eligible.map((instrument, index) => ({ instrument, weight: exponentials[index] / total }))
  })
}
