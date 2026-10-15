import { ARTICULATION_NOTES, AUDIO_PLAYBACK_CC, DANCE_VOICE_RANGES, MIDI_CHANNELS, MIDI_PORT_NAME } from '../../config/midi'
import type { MidiSignal } from '../../types/performance'
import { MidiRecorder } from './MidiRecorder'

type MidiListener = (signal: MidiSignal) => void
type MidiConnectionListener = () => void

export interface MidiOutputOption {
  id: string
  name: string
}

export class MidiService {
  readonly recorder = new MidiRecorder()
  readonly pianoRoll = new MidiRecorder()
  private output: MIDIOutput | null = null
  private access: MIDIAccess | null = null
  private listeners = new Set<MidiListener>()
  private connectionListeners = new Set<MidiConnectionListener>()
  private lastCc = new Map<string, number>()
  private noteTimers = new Map<string, number>()
  private activeNotes = new Set<string>()
  private outputEnabled = true
  private hardwareOutputEnabled = false
  error: string | null = null

  get connected() {
    return this.output?.state === 'connected'
  }

  get outputName() {
    return this.output?.name ?? MIDI_PORT_NAME
  }

  get outputId() {
    return this.output?.id ?? null
  }

  get sendingEnabled() {
    return this.outputEnabled
  }

  get outputOptions(): MidiOutputOption[] {
    if (!this.access) return []
    return Array.from(this.access.outputs.values())
      .filter((output) => output.state === 'connected')
      .map((output) => ({
        id: output.id,
        name: output.name ?? output.manufacturer ?? '未命名 MIDI 输出',
      }))
  }

  async connect(outputId?: string) {
    const requestMIDIAccess = navigator.requestMIDIAccess
    const capabilityError = getMidiCapabilityError()
    if (capabilityError || !requestMIDIAccess) {
      this.error = capabilityError ?? '当前浏览器未提供 Web MIDI。请使用桌面版 Chrome 或 Edge；视觉预览仍可正常使用。'
      return false
    }
    try {
      if (!this.access) {
        this.access = await requestMIDIAccess.call(navigator, { sysex: false })
        this.access.addEventListener('statechange', this.handlePortStateChange)
      }
      const outputs = Array.from(this.access.outputs.values()).filter((output) => output.state === 'connected')
      const selectedOutput = outputId
        ? outputs.find((output) => output.id === outputId)
        : outputs.find((output) => output.name === MIDI_PORT_NAME)
          ?? outputs.find((output) => output.name?.includes('loopMIDI'))
          ?? outputs[0]
      if (!selectedOutput) {
        this.output = null
        this.error = outputId
          ? '所选 MIDI 输出已不可用，请重新选择端口。'
          : `未检测到 MIDI 输出。请先创建 ${MIDI_PORT_NAME} 或连接其他 MIDI 设备。`
        this.notifyConnectionChange()
        return false
      }
      if (this.output && this.output.id !== selectedOutput.id) await this.closeCurrentOutput()
      this.output = selectedOutput
      await selectedOutput.open()
      this.stopAudio()
      this.error = null
      this.notifyConnectionChange()
      return true
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (
        (error instanceof DOMException && (error.name === 'SecurityError' || error.name === 'NotAllowedError'))
        || /permission|not granted|denied/i.test(message)
      ) {
        this.error = 'Web MIDI 权限未授予。请使用桌面版 Chrome 或 Edge 打开本地页面，并在网站设置中允许 MIDI 设备访问后重试。'
      } else {
        this.error = message ? `MIDI 连接失败：${message}` : 'MIDI 权限请求失败。'
      }
      this.notifyConnectionChange()
      return false
    }
  }

  async selectOutput(outputId: string) {
    if (this.output?.id === outputId && this.connected) return true
    return this.connect(outputId)
  }

  async disconnect() {
    const output = this.output
    if (!output) return false

    await this.closeCurrentOutput()
    this.error = null
    this.notifyConnectionChange()
    return true
  }

  setHardwareOutputEnabled(enabled: boolean) {
    if (this.hardwareOutputEnabled === enabled) return
    this.allNotesOff()
    this.hardwareOutputEnabled = enabled
  }

  setSendingEnabled(enabled: boolean) {
    if (this.outputEnabled === enabled) return
    if (enabled) this.outputEnabled = true
    this.stopAudio()
    this.allNotesOff()
    this.outputEnabled = enabled
  }

  subscribe(listener: MidiListener) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  subscribeConnection(listener: MidiConnectionListener) {
    this.connectionListeners.add(listener)
    return () => {
      this.connectionListeners.delete(listener)
    }
  }

  noteOn(channel: number, note: number, velocity: number, label?: string) {
    if (!this.isNoteAllowed(channel, note)) return
    this.send('noteOn', channel, note, velocity, label)
  }

  noteOff(channel: number, note: number, label?: string) {
    this.send('noteOff', channel, note, 0, label)
  }

  triggerNote(channel: number, note: number, velocity: number, durationMs = 160, label?: string) {
    if (!this.isNoteAllowed(channel, note)) return
    const key = `${channel}:${note}`
    const existingTimer = this.noteTimers.get(key)
    if (existingTimer) window.clearTimeout(existingTimer)
    this.noteOn(channel, note, velocity, label)
    const timer = window.setTimeout(() => {
      this.noteOff(channel, note, label)
      this.noteTimers.delete(key)
    }, durationMs)
    this.noteTimers.set(key, timer)
  }

  triggerImmediateNote(channel: number, note: number, velocity: number, label?: string) {
    if (!isMidiDataByte(channel, 15) || !isMidiDataByte(note) || !isMidiDataByte(velocity)) return
    this.send('noteOn', channel, note, velocity, label)
    this.send('noteOff', channel, note, 0, label)
  }

  triggerConfiguredNote(channel: number, note: number, velocity: number, durationMs = 160, label?: string) {
    if (!isMidiDataByte(channel, 15) || !isMidiDataByte(note) || !isMidiDataByte(velocity)) return
    const key = `configured:${channel}:${note}`
    const existingTimer = this.noteTimers.get(key)
    if (existingTimer) window.clearTimeout(existingTimer)
    this.send('noteOn', channel, note, velocity, label)
    const timer = window.setTimeout(() => {
      this.send('noteOff', channel, note, 0, label)
      this.noteTimers.delete(key)
    }, Math.max(1, durationMs))
    this.noteTimers.set(key, timer)
  }

  cc(channel: number, controller: number, value: number, label?: string, deadband = 1) {
    const clamped = Math.round(Math.min(127, Math.max(0, value)))
    const key = `${channel}:${controller}`
    const previous = this.lastCc.get(key)
    if (previous !== undefined && Math.abs(previous - clamped) < deadband) return
    this.lastCc.set(key, clamped)
    this.send('cc', channel, controller, clamped, label)
  }

  triggerCc(channel: number, controller: number, value = 127, label?: string) {
    const clamped = Math.round(Math.min(127, Math.max(0, value)))
    this.send('cc', channel, controller, clamped, label)
  }

  stopAudio(label = '停止所有音频') {
    this.triggerCc(MIDI_CHANNELS.effects, AUDIO_PLAYBACK_CC.stopAll, 127, label)
  }

  allNotesOff() {
    this.noteTimers.forEach((timer) => window.clearTimeout(timer))
    this.noteTimers.clear()
    this.activeNotes.clear()
    for (let channel = 0; channel < 16; channel += 1) {
      this.cc(channel, 120, 0, 'All Sound Off', 0)
      this.cc(channel, 123, 0, 'All Notes Off', 0)
    }
  }

  releaseChannelNotes(channel: number, label = 'Channel Notes Release') {
    this.noteTimers.forEach((timer, key) => {
      if (timerChannel(key) !== channel) return
      window.clearTimeout(timer)
      this.noteTimers.delete(key)
    })

    const prefix = `${channel}:`
    Array.from(this.activeNotes)
      .filter((key) => key.startsWith(prefix))
      .forEach((key) => this.noteOff(channel, Number(key.slice(prefix.length)), label))
  }

  private readonly handlePortStateChange = () => {
    if (this.output?.state === 'disconnected') {
      const disconnectedName = this.output.name ?? '所选 MIDI 输出'
      this.output = null
      this.lastCc.clear()
      this.error = `${disconnectedName} 已断开，请选择可用端口。`
    }
    this.notifyConnectionChange()
  }

  private async closeCurrentOutput() {
    const output = this.output
    if (!output) return
    this.stopAudio()
    this.allNotesOff()
    try {
      await output.close()
    } finally {
      this.output = null
      this.lastCc.clear()
    }
  }

  private notifyConnectionChange() {
    this.connectionListeners.forEach((listener) => listener())
  }

  private isNoteAllowed(channel: number, note: number) {
    if (!isMidiDataByte(channel, 15) || !isMidiDataByte(note)) return false
    if (channel === MIDI_CHANNELS.danceGuzheng && Object.values(ARTICULATION_NOTES.guzheng).some(value => value === note)) return true
    if (channel === MIDI_CHANNELS.violinLow && Object.values(ARTICULATION_NOTES.violin).some(value => value === note)) return true
    return Object.values(DANCE_VOICE_RANGES).flat().some(voice => voice.channel === channel && inRange(note, voice))
  }

  private send(type: MidiSignal['type'], channel: number, data1: number, data2: number, label?: string) {
    const statusBase = type === 'noteOn' ? 0x90 : type === 'noteOff' ? 0x80 : 0xb0
    const signal: MidiSignal = {
      type,
      channel,
      data1,
      data2,
      timestamp: performance.now(),
      label,
    }
    const noteKey = `${channel}:${data1}`
    if (type === 'noteOn' && data2 > 0) this.activeNotes.add(noteKey)
    if (type === 'noteOff' || (type === 'noteOn' && data2 === 0)) this.activeNotes.delete(noteKey)
    if (this.outputEnabled && this.hardwareOutputEnabled) this.output?.send([statusBase | channel, data1, data2])
    this.recorder.capture(signal)
    this.pianoRoll.capture(signal)
    this.listeners.forEach((listener) => listener(signal))
  }
}

function inRange(note: number, range: { min: number; max: number }) {
  return note >= range.min && note <= range.max
}

function isMidiDataByte(value: number, max = 127) {
  return Number.isInteger(value) && value >= 0 && value <= max
}

function timerChannel(key: string) {
  const parts = key.split(':')
  return Number(parts.length === 3 ? parts[1] : parts[0])
}

function getMidiCapabilityError() {
  if (!window.isSecureContext) {
    return 'Web MIDI 需要安全连接。请使用桌面版 Chrome 或 Edge 打开 http://localhost 地址，或通过 HTTPS 访问。'
  }
  if (typeof navigator.requestMIDIAccess !== 'function') {
    return '当前浏览器未提供 Web MIDI。请使用桌面版 Chrome 或 Edge；视觉预览仍可正常使用。'
  }
  return null
}
