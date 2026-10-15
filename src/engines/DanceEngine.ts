import { Midi } from '@tonejs/midi'
import { DEFAULT_DANCE_SETTINGS, type DanceSettings } from '../config/dance'
import { ARTICULATION_NOTES, AUDIO_PLAYBACK_CC, DANCE_VOICE_RANGES, MIDI_CHANNELS, PERCUSSION_NOTES, midiNoteName } from '../config/midi'
import { landmarkPoint } from '../lib/math'
import type { DanceStyle, StagePoint } from '../types/performance'
import type { EngineContext, PerformanceEngine } from './types'

const FIVE_NOTE_SCALE = Array.from({ length: 3 }, (_, octaveIndex) => {
  const octave = octaveIndex + 4
  return [0, 2, 4, 7, 9].map((interval) => octave * 12 + interval)
}).flat()

const CELLO_RANGE = DANCE_VOICE_RANGES.modern[0]
const XIAO_RANGE = DANCE_VOICE_RANGES.chinese[1]
const GUZHENG_RANGE = DANCE_VOICE_RANGES.chinese[2]
const CELLO_SCALE = FIVE_NOTE_SCALE.filter((note) => note >= CELLO_RANGE.min && note <= CELLO_RANGE.max)
const XIAO_SCALE = FIVE_NOTE_SCALE.filter((note) => note >= XIAO_RANGE.min && note <= XIAO_RANGE.max)
const GUZHENG_BASE_SCALE = FIVE_NOTE_SCALE.filter((note) => note + 12 >= GUZHENG_RANGE.min && note + 12 <= GUZHENG_RANGE.max)

const TRACKED_LIMBS = [
  { id: 16, name: '右手' },
  { id: 15, name: '左手' },
  { id: 28, name: '右足' },
  { id: 27, name: '左足' },
] as const

const PATTERN_FILES = [
  'f (1).mid', 'f (2).mid', 'f (3).mid', 'f (4).mid',
  's (1).mid', 's (2).mid',
] as const

interface MotionBuffer {
  bodyX: number[]
  bodyY: number[]
}

interface PatternEvent {
  time: number
  pitch: number
  velocity: number
}

interface Pattern {
  name: string
  events: PatternEvent[]
}

type MelodicDanceStyle = Exclude<DanceStyle, 'rhythm'>

export const CHINESE_DANCE_VELOCITY_SCALE = 0.85

export function attenuateChineseDanceVelocity(velocity: number) {
  return Math.max(1, Math.min(127, Math.round(velocity * CHINESE_DANCE_VELOCITY_SCALE)))
}

export class DanceEngine implements PerformanceEngine {
  style: MelodicDanceStyle = 'chinese'
  settings: DanceSettings = { ...DEFAULT_DANCE_SETTINGS }
  private buffers = new Map<number, MotionBuffer>()
  private patterns: Pattern[] = []
  private patternLoadStarted = false
  private patternPlaying = false
  private patternEvents: PatternEvent[] = []
  private patternStartedAt = 0
  private activePatternNotes = new Set<number>()
  private repeatCountdown = 2
  private firstFrameAt = 0
  private rest = 0
  private audioStarted = false
  private audioRunning = false
  private active = false
  private activeStyle: MelodicDanceStyle = 'chinese'
  private lastCello = 60
  private lastXiao = 60
  private lastGuzhengBase = 60
  private activeCello = 60
  private activeXiao = 60
  private activeGuzheng = 72
  private lastLimb = '待机'

  initialize() {
    if (this.patternLoadStarted) return
    this.patternLoadStarted = true
    void Promise.all(PATTERN_FILES.map(async (name) => {
      const response = await fetch(`/patterns/${encodeURIComponent(name)}`)
      if (!response.ok) throw new Error(`Pattern ${name} load failed: ${response.status}`)
      const midi = new Midi(await response.arrayBuffer())
      const track = midi.tracks[0]
      const events = (track?.notes ?? []).flatMap((note) => {
        const taikoNote = PERCUSSION_NOTES.taiko[Math.abs(note.midi) % PERCUSSION_NOTES.taiko.length]
        return [
          { time: note.time, pitch: taikoNote, velocity: Math.round(note.velocity * 127) },
          { time: note.time + note.duration, pitch: taikoNote, velocity: 0 },
        ]
      }).sort((a, b) => a.time - b.time)
      return { name, events }
    })).then((patterns) => {
      this.patterns = patterns
    }).catch(() => {
      this.patterns = []
    })
  }

  process(frame: Parameters<PerformanceEngine['process']>[0], context: EngineContext) {
    this.activate(context)
    if (this.style !== this.activeStyle) this.changeStyle(context)
    if (!frame.pose) {
      this.pauseAudio(context)
      return this.metrics(0, false)
    }
    if (!this.firstFrameAt) this.firstFrameAt = frame.timestamp

    const center = averageLandmarks(frame.pose, [11, 12, 23, 24])
    const movementByLimb = TRACKED_LIMBS.map((limb) => ({
      ...limb,
      amount: this.trackMovement(limb.id, landmarkPoint(frame.pose![limb.id]), center),
    }))
    const rightHand = movementByLimb[0].amount
    const leftHand = movementByLimb[1].amount
    const movement = rightHand > this.settings.movementThreshold || leftHand > this.settings.movementThreshold
    const strongest = movementByLimb.reduce((peak, limb) => limb.amount > peak.amount ? limb : peak)

    if (movement && this.rest > this.settings.noteRestFrames) {
      this.playGeneratedVoices(strongest.name, landmarkPoint(frame.pose[strongest.id]), context)
      if (this.style === 'modern') this.startAudio(context)
      this.rest = 0
    } else if (!movement) {
      this.rest += 1
    }

    if (this.style === 'chinese' && (movement || this.rest < this.settings.patternRestFrames)) {
      if (!this.patternPlaying && frame.timestamp - this.firstFrameAt >= this.settings.patternStartDelayMs) {
        this.startNextPattern(frame.timestamp)
      }
      this.playPattern(frame.timestamp, context)
    }

    return this.metrics(Math.max(rightHand, leftHand), movement)
  }

  activate(context: EngineContext) {
    if (this.active) return
    this.active = true
    this.activeStyle = this.style
    if (this.activeStyle === 'chinese') this.sendGuzhengArticulation('tremolo', context)
  }

  reset(context: EngineContext) {
    context.midi.noteOff(MIDI_CHANNELS.violinLow, this.activeCello, 'Dance Cello Reset')
    context.midi.noteOff(MIDI_CHANNELS.danceXiao, this.activeXiao, 'Dance Xiao Reset')
    context.midi.noteOff(MIDI_CHANNELS.danceGuzheng, this.activeGuzheng, 'Dance Guzheng Reset')
    this.activePatternNotes.forEach((note) => context.midi.noteOff(MIDI_CHANNELS.taiko, note, 'Dance Pattern Reset'))
    if (this.active) this.leaveStyle(this.activeStyle, context)
    this.buffers.clear()
    this.patternPlaying = false
    this.patternEvents = []
    this.activePatternNotes.clear()
    this.repeatCountdown = 2
    this.firstFrameAt = 0
    this.rest = 0
    this.audioStarted = false
    this.audioRunning = false
    this.active = false
    this.activeStyle = this.style
  }

  private trackMovement(id: number, point: StagePoint, center: StagePoint) {
    const buffer = this.buffers.get(id) ?? {
      bodyX: Array(this.settings.movementBufferLength).fill(0),
      bodyY: Array(this.settings.movementBufferLength).fill(0),
    }
    resizeMotionBuffer(buffer.bodyX, this.settings.movementBufferLength)
    resizeMotionBuffer(buffer.bodyY, this.settings.movementBufferLength)
    buffer.bodyX.shift()
    buffer.bodyY.shift()
    buffer.bodyX.push(point.x - center.x)
    buffer.bodyY.push(point.y - center.y)
    this.buffers.set(id, buffer)
    const ax = secondDifference(buffer.bodyX)
    const ay = secondDifference(buffer.bodyY)
    return Math.hypot(ax, ay)
  }

  private playGeneratedVoices(limb: string, point: StagePoint, context: EngineContext) {
    if (this.style === 'modern') {
      context.midi.noteOff(MIDI_CHANNELS.violinLow, this.activeCello, 'Dance Cello Previous')
      this.lastCello = chooseNote(CELLO_SCALE, this.lastCello, this.settings.noteLambda)
      this.activeCello = this.lastCello
      context.midi.noteOn(MIDI_CHANNELS.violinLow, this.activeCello, this.settings.melodyVelocity, `Dance ${limb} Cello`)
      context.emitPulse({ kind: 'trail', label: `${midiNoteName(this.activeCello)} · 大提琴`, point, strength: this.settings.melodyVelocity / 127 })
      this.lastLimb = limb
      return
    }

    context.midi.noteOff(MIDI_CHANNELS.danceXiao, this.activeXiao, 'Dance Xiao Previous')
    context.midi.noteOff(MIDI_CHANNELS.danceGuzheng, this.activeGuzheng, 'Dance Guzheng Previous')

    this.lastXiao = chooseNote(XIAO_SCALE, this.lastXiao, this.settings.noteLambda)
    this.lastGuzhengBase = chooseNote(GUZHENG_BASE_SCALE, this.lastGuzhengBase, this.settings.noteLambda)
    this.activeXiao = this.lastXiao
    this.activeGuzheng = this.lastGuzhengBase + 12
    const velocity = attenuateChineseDanceVelocity(this.settings.melodyVelocity)

    context.midi.noteOn(MIDI_CHANNELS.danceXiao, this.activeXiao, velocity, `Dance ${limb} Xiao`)
    context.midi.noteOn(MIDI_CHANNELS.danceGuzheng, this.activeGuzheng, velocity, `Dance ${limb} Guzheng`)
    context.emitPulse({ kind: 'trail', label: `${midiNoteName(this.activeXiao)} · 萧 / 古筝`, point, strength: velocity / 127 })
    this.lastLimb = limb
  }

  private startNextPattern(timestamp: number) {
    if (!this.patterns.length) return
    let pattern = this.patterns.find((item) => item.name === 's (2).mid') ?? this.patterns[0]
    if (this.repeatCountdown === 0) {
      pattern = this.patterns[Math.floor(Math.random() * this.patterns.length)]
      this.repeatCountdown = 2
    }
    this.repeatCountdown -= 1
    this.patternEvents = pattern.events.map((event) => ({ ...event }))
    this.patternStartedAt = timestamp
    this.patternPlaying = true
  }

  private playPattern(timestamp: number, context: EngineContext) {
    if (!this.patternPlaying) return
    const elapsedSeconds = (timestamp - this.patternStartedAt) / 1000
    if (!this.patternEvents.length || elapsedSeconds < this.patternEvents[0].time / this.settings.patternSpeed) return
    const onset = this.patternEvents[0].time
    while (this.patternEvents.length && this.patternEvents[0].time === onset) {
      const event = this.patternEvents.shift()!
      if (event.velocity > 0) {
        context.midi.noteOn(MIDI_CHANNELS.taiko, event.pitch, attenuateChineseDanceVelocity(event.velocity), 'Dance Taiko Pattern')
        this.activePatternNotes.add(event.pitch)
      } else {
        context.midi.noteOff(MIDI_CHANNELS.taiko, event.pitch, 'Dance Taiko Pattern')
        this.activePatternNotes.delete(event.pitch)
      }
    }
    if (!this.patternEvents.length) this.patternPlaying = false
  }

  private startAudio(context: EngineContext) {
    if (this.audioStarted) return
    this.audioStarted = true
    context.midi.triggerCc(MIDI_CHANNELS.effects, AUDIO_PLAYBACK_CC.audio2, 127, '现代舞蹈 · 播放音频 2')
  }

  private pauseAudio(context: EngineContext) {
    if (!this.audioStarted || !this.audioRunning) return
    this.audioRunning = false
    context.danceAudio?.pause()
  }

  private stopAudio(context: EngineContext) {
    if (!this.audioStarted) return
    context.midi.stopAudio('现代舞蹈 · 关闭音频 2')
    this.pauseAudio(context)
    this.audioStarted = false
  }

  private sendGuzhengArticulation(articulation: keyof typeof ARTICULATION_NOTES.guzheng, context: EngineContext) {
    const note = ARTICULATION_NOTES.guzheng[articulation]
    const label = articulation === 'tremolo' ? 'Dance Guzheng Tremolo F1' : 'Dance Guzheng Single C1'
    context.midi.noteOn(MIDI_CHANNELS.danceGuzheng, note, 64, label)
    context.midi.noteOff(MIDI_CHANNELS.danceGuzheng, note, label)
  }

  private leaveStyle(style: MelodicDanceStyle, context: EngineContext) {
    if (style === 'modern') this.stopAudio(context)
    else this.sendGuzhengArticulation('single', context)
  }

  private metrics(movement: number, active: boolean) {
    const modern = this.style === 'modern'
    return {
      primary: modern
        ? { label: '现代温柔', value: `大提琴 ${midiNoteName(this.activeCello)}` }
        : { label: '中国古典', value: `${midiNoteName(this.activeXiao)} / ${midiNoteName(this.activeGuzheng)}` },
      secondary: { label: '参考运动量', value: movement.toFixed(1) },
      gesture: active
        ? modern
          ? `${this.lastLimb}触发 · 大提琴 · 音频 2 (CH1 CC103)`
          : `${this.lastLimb}触发 · 太鼓 Pattern / 萧 / 古筝 · V${attenuateChineseDanceVelocity(this.settings.melodyVelocity)}`
        : modern
          ? '等待动作 · 大提琴与音频 2 已就绪'
          : this.patterns.length ? '等待动作 · 太鼓 Pattern 已就绪' : '等待动作 · 正在载入太鼓 Pattern',
    }
  }

  private changeStyle(context: EngineContext) {
    context.midi.noteOff(MIDI_CHANNELS.violinLow, this.activeCello, 'Dance Style Change')
    context.midi.noteOff(MIDI_CHANNELS.danceXiao, this.activeXiao, 'Dance Style Change')
    context.midi.noteOff(MIDI_CHANNELS.danceGuzheng, this.activeGuzheng, 'Dance Style Change')
    this.activePatternNotes.forEach((note) => context.midi.noteOff(MIDI_CHANNELS.taiko, note, 'Dance Style Change'))
    this.leaveStyle(this.activeStyle, context)
    this.activePatternNotes.clear()
    this.patternEvents = []
    this.patternPlaying = false
    this.rest = 0
    this.firstFrameAt = 0
    this.activeStyle = this.style
    if (this.activeStyle === 'chinese') this.sendGuzhengArticulation('tremolo', context)
  }
}

function averageLandmarks(landmarks: NonNullable<Parameters<PerformanceEngine['process']>[0]['pose']>, ids: number[]) {
  return ids.reduce((point, id) => ({
    x: point.x + landmarks[id].x / ids.length,
    y: point.y + landmarks[id].y / ids.length,
  }), { x: 0, y: 0 })
}

function secondDifference(values: number[], averagePoints = 3) {
  const recent = values.slice(-averagePoints * 3)
  if (recent.length < averagePoints * 3) return 0
  const first = recent.slice(0, averagePoints).reduce((sum, value) => sum + value, 0)
  const middle = recent.slice(averagePoints, averagePoints * 2).reduce((sum, value) => sum + value, 0)
  const last = recent.slice(averagePoints * 2).reduce((sum, value) => sum + value, 0)
  return Math.abs(first - 2 * middle + last) * 100
}

function resizeMotionBuffer(buffer: number[], length: number) {
  if (buffer.length > length) buffer.splice(0, buffer.length - length)
  while (buffer.length < length) buffer.unshift(0)
}

function chooseNote(scale: number[], lastNote: number, lambda: number) {
  const available = scale.filter((note) => note !== lastNote)
  const weights = available.map((note) => lambda * Math.exp(-lambda * Math.abs(note - lastNote)))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let cursor = Math.random() * total
  for (let index = 0; index < available.length; index += 1) {
    cursor -= weights[index]
    if (cursor <= 0) return available[index]
  }
  return available.at(-1) ?? scale[0]
}
