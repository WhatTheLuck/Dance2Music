import type { NormalizedLandmark } from '@mediapipe/tasks-vision'

export type DanceStyle = 'chinese' | 'modern' | 'rhythm'

export type VideoSource = 'camera' | 'demo'

export interface HandPose {
  handedness: 'Left' | 'Right'
  landmarks: NormalizedLandmark[]
}

export interface TrackingFrame {
  timestamp: number
  hands: HandPose[]
  /** Raw detector result before short missing-frame stabilization. */
  handsDetected?: boolean
  pose: NormalizedLandmark[] | null
  inferenceFps: number
  inferenceMs: number
}

export interface StagePoint {
  x: number
  y: number
  z?: number
}

export interface MidiSignal {
  type: 'noteOn' | 'noteOff' | 'cc'
  channel: number
  data1: number
  data2: number
  timestamp: number
  label?: string
}

export interface PerformancePulse {
  id: number
  kind: 'note' | 'control' | 'hit' | 'trail'
  label: string
  point: StagePoint
  strength: number
  createdAt: number
}

export interface EngineMetrics {
  primary: { label: string; value: string }
  secondary: { label: string; value: string }
  gesture: string
  sequencerStep?: number
  sequencerHit?: {
    step: number
    instrumentIds: string[]
    triggeredAt: number
  }
}

export interface RecordedTake {
  startedAt: number
  durationMs: number
  noteCount: number
}

export interface RecordedMidiNote {
  note: number
  velocity: number
  channel: number
  startMs: number
  durationMs: number
  active: boolean
}

export interface MidiRecordingSnapshot {
  elapsedMs: number
  capturedAt: number
  notes: RecordedMidiNote[]
}
