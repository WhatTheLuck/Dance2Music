export const MIDI_PORT_NAME = 'loopMIDI Port 1'

export const MIDI_CHANNELS = {
  effects: 0,
  danceXiao: 11,
  danceGuzheng: 0,
  taiko: 9,
  violinLow: 7,
  rhythmPercussion: 12,
} as const

export const AUDIO_PLAYBACK_CC = { stopAll: 119, audio2: 103 } as const

export const ARTICULATION_NOTES = {
  guzheng: { single: 24, tremolo: 29 },
  violin: { sustain: 12, spiccato: 14 },
} as const

export const PERCUSSION_NOTES = {
  taiko: [36, 37, 43, 48, 60, 87, 89],
} as const

export const DANCE_VOICE_RANGES = {
  chinese: [
    { id: 'taiko', label: '太鼓', channel: MIDI_CHANNELS.taiko, min: 36, max: 89, color: '#ffb85c' },
    { id: 'xiao', label: '萧', channel: MIDI_CHANNELS.danceXiao, min: 45, max: 79, color: '#63d8ff' },
    { id: 'guzheng', label: '古筝', channel: MIDI_CHANNELS.danceGuzheng, min: 72, max: 100, color: '#b8ff27' },
  ],
  modern: [
    { id: 'cello', label: '大提琴', channel: MIDI_CHANNELS.violinLow, min: 48, max: 79, color: '#d9a7ff' },
  ],
  rhythm: [
    { id: 'rhythmDrums', label: '节奏打击', channel: MIDI_CHANNELS.rhythmPercussion, min: 36, max: 51, color: '#ffb45f' },
  ],
} as const

export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

export function midiNoteName(note: number) {
  // Project-wide scientific pitch notation: MIDI note 0 is C-1 and MIDI 60 is C4.
  return `${NOTE_NAMES[note % 12]}${Math.floor(note / 12) - 1}`
}
