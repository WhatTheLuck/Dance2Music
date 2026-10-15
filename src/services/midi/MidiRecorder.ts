import { Midi } from '@tonejs/midi'
import type { MidiRecordingSnapshot, MidiSignal, RecordedTake } from '../../types/performance'

interface PendingNote {
  note: number
  velocity: number
  channel: number
  startedAt: number
}

interface CompletedNote extends PendingNote {
  durationMs: number
}

export class MidiRecorder {
  private recording = false
  private startedAt = 0
  private stoppedAt = 0
  private active = new Map<string, PendingNote>()
  private notes: CompletedNote[] = []
  private controls: MidiSignal[] = []

  get isRecording() {
    return this.recording
  }

  start() {
    this.startedAt = performance.now()
    this.stoppedAt = 0
    this.notes = []
    this.controls = []
    this.active.clear()
    this.recording = true
  }

  stop(): RecordedTake {
    const stoppedAt = performance.now()
    this.stoppedAt = stoppedAt
    this.active.forEach((note) => this.finishNote(note, stoppedAt))
    this.active.clear()
    this.recording = false
    return {
      startedAt: this.startedAt,
      durationMs: Math.max(0, stoppedAt - this.startedAt),
      noteCount: this.notes.length,
    }
  }

  capture(signal: MidiSignal) {
    if (!this.recording) return
    const key = `${signal.channel}:${signal.data1}`
    if (signal.type === 'noteOn' && signal.data2 > 0) {
      const existing = this.active.get(key)
      if (existing) this.finishNote(existing, signal.timestamp)
      this.active.set(key, {
        note: signal.data1,
        velocity: signal.data2,
        channel: signal.channel,
        startedAt: signal.timestamp,
      })
      return
    }
    if (signal.type === 'noteOff' || (signal.type === 'noteOn' && signal.data2 === 0)) {
      const active = this.active.get(key)
      if (active) {
        this.finishNote(active, signal.timestamp)
        this.active.delete(key)
      }
      return
    }
    if (signal.type === 'cc') this.controls.push(signal)
  }

  snapshot(now = performance.now()): MidiRecordingSnapshot {
    const elapsedMs = this.recording
      ? Math.max(0, now - this.startedAt)
      : Math.max(0, this.stoppedAt - this.startedAt)
    const completed = this.notes.map((note) => ({
      note: note.note,
      velocity: note.velocity,
      channel: note.channel,
      startMs: Math.max(0, note.startedAt - this.startedAt),
      durationMs: note.durationMs,
      active: false,
    }))
    const active = Array.from(this.active.values(), (note) => ({
      note: note.note,
      velocity: note.velocity,
      channel: note.channel,
      startMs: Math.max(0, note.startedAt - this.startedAt),
      durationMs: Math.max(40, now - note.startedAt),
      active: true,
    }))
    return { elapsedMs, capturedAt: now, notes: [...completed, ...active] }
  }

  download(filename = 'dance2music-take.mid') {
    const midi = this.toMidi()
    const bytes = midi.toArray()
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    const blob = new Blob([buffer], { type: 'audio/midi' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  toQuantizedEvents(bpm = 120, subdivision = 4) {
    const step = (60_000 / bpm) / subdivision
    return this.notes.map((note) => ({
      pitch: note.note,
      velocity: note.velocity,
      channel: note.channel,
      startMs: Math.round((note.startedAt - this.startedAt) / step) * step,
      durationMs: Math.max(step, Math.round(note.durationMs / step) * step),
    }))
  }

  private finishNote(note: PendingNote, stoppedAt: number) {
    this.notes.push({ ...note, durationMs: Math.max(40, stoppedAt - note.startedAt) })
  }

  private toMidi() {
    const midi = new Midi()
    midi.header.setTempo(120)
    const tracks = new Map<number, ReturnType<Midi['addTrack']>>()
    this.notes.forEach((note) => {
      let track = tracks.get(note.channel)
      if (!track) {
        track = midi.addTrack()
        track.channel = note.channel
        track.name = `Dance2Music CH ${note.channel + 1}`
        tracks.set(note.channel, track)
      }
      track.addNote({
        midi: note.note,
        time: Math.max(0, note.startedAt - this.startedAt) / 1000,
        duration: note.durationMs / 1000,
        velocity: note.velocity / 127,
      })
    })
    return midi
  }
}
