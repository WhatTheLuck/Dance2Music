import type { MidiService } from '../services/midi/MidiService'
import type { EngineMetrics, PerformancePulse, TrackingFrame } from '../types/performance'

export interface EngineContext {
  midi: MidiService
  emitPulse: (pulse: Omit<PerformancePulse, 'id' | 'createdAt'>) => void
  danceAudio?: {
    hasSource: () => boolean
    play: () => void
    pause: () => void
  }
}

export interface PerformanceEngine {
  process(frame: TrackingFrame, context: EngineContext): EngineMetrics
  reset?(context: EngineContext): void
}

export const EMPTY_METRICS: EngineMetrics = {
  primary: { label: '等待动作', value: '待机' },
  secondary: { label: '手势', value: '未识别' },
  gesture: '进入画面开始演奏',
}
