import type { MidiRecorder } from '../midi/MidiRecorder'

export async function exportQuantizedScore(recorder: MidiRecorder, bpm: number) {
  const events = recorder.toQuantizedEvents(bpm)
  if (!events.length) throw new Error('当前录制中没有可导出的音符。')
  const blob = new Blob([buildQuantizedMusicXml(events, bpm)], { type: 'application/vnd.recordare.musicxml+xml' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'dance2music-quantized.musicxml'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

interface QuantizedScoreEvent {
  pitch: number
  velocity: number
  channel: number
  startMs: number
  durationMs: number
}

interface TickScoreEvent extends QuantizedScoreEvent {
  startTick: number
  endTick: number
}

const SCORE_DIVISIONS = 4

const SCORE_MEASURE_TICKS = SCORE_DIVISIONS * 4

export function buildQuantizedMusicXml(events: QuantizedScoreEvent[], bpm: number) {
  const safeBpm = Math.round(Math.min(240, Math.max(40, bpm || 120)))
  const beatMs = 60_000 / safeBpm
  const byChannel = new Map<number, TickScoreEvent[]>()
  events.forEach((event) => {
    const startTick = Math.max(0, Math.round(event.startMs / beatMs * SCORE_DIVISIONS))
    const durationTicks = Math.max(1, Math.round(event.durationMs / beatMs * SCORE_DIVISIONS))
    const normalized = { ...event, startTick, endTick: startTick + durationTicks }
    const channelEvents = byChannel.get(event.channel) ?? []
    channelEvents.push(normalized)
    byChannel.set(event.channel, channelEvents)
  })

  const channels = [...byChannel.keys()].sort((a, b) => a - b)
  if (!channels.length) throw new Error('当前录制中没有可导出的音符。')
  const partList = channels.map((channel, index) => `
    <score-part id="P${index + 1}">
      <part-name>Dance2Music Channel ${channel + 1}</part-name>
      <score-instrument id="P${index + 1}-I1"><instrument-name>MIDI Channel ${channel + 1}</instrument-name></score-instrument>
      <midi-instrument id="P${index + 1}-I1"><midi-channel>${channel + 1}</midi-channel></midi-instrument>
    </score-part>`).join('')
  const parts = channels.map((channel, index) => renderMusicXmlPart(index + 1, byChannel.get(channel)!, safeBpm)).join('')

  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work><work-title>Dance2Music Quantized Take</work-title></work>
  <identification><encoding><software>Dance2Music</software><encoding-date>${new Date().toISOString().slice(0, 10)}</encoding-date></encoding></identification>
  <part-list>${partList}
  </part-list>${parts}
</score-partwise>`
}

function renderMusicXmlPart(partNumber: number, events: TickScoreEvent[], bpm: number) {
  const voices = assignVoices(events)
  const totalTicks = Math.max(SCORE_MEASURE_TICKS, ...events.map((event) => event.endTick))
  const measureCount = Math.ceil(totalTicks / SCORE_MEASURE_TICKS)
  const measures = Array.from({ length: measureCount }, (_, measureIndex) => {
    const measureStart = measureIndex * SCORE_MEASURE_TICKS
    const renderedVoices = voices.map((voice, voiceIndex) => {
      const backup = voiceIndex ? `      <backup><duration>${SCORE_MEASURE_TICKS}</duration></backup>\n` : ''
      return backup + renderMeasureVoice(voice, voiceIndex + 1, measureStart)
    }).join('')
    const attributes = measureIndex === 0
      ? `
      <attributes>
        <divisions>${SCORE_DIVISIONS}</divisions>
        <key><fifths>0</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`
      : ''
    return `
    <measure number="${measureIndex + 1}">${attributes}
${renderedVoices}    </measure>`
  }).join('')
  return `
  <part id="P${partNumber}">${measures}
  </part>`
}

function assignVoices(events: TickScoreEvent[]) {
  const voices: TickScoreEvent[][] = []
  const voiceEnds: number[] = []
  ;[...events].sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch).forEach((event) => {
    let voiceIndex = voiceEnds.findIndex((endTick) => endTick <= event.startTick)
    if (voiceIndex < 0) {
      voiceIndex = voices.length
      voices.push([])
      voiceEnds.push(0)
    }
    voices[voiceIndex].push(event)
    voiceEnds[voiceIndex] = event.endTick
  })
  return voices
}

function renderMeasureVoice(events: TickScoreEvent[], voice: number, measureStart: number) {
  const measureEnd = measureStart + SCORE_MEASURE_TICKS
  const pieces = events
    .filter((event) => event.startTick < measureEnd && event.endTick > measureStart)
    .map((event) => ({ event, start: Math.max(measureStart, event.startTick), end: Math.min(measureEnd, event.endTick) }))
  let cursor = measureStart
  let xml = ''
  pieces.forEach(({ event, start, end }) => {
    if (start > cursor) xml += renderRest(start - cursor, voice)
    xml += renderScoreNote(event, end - start, voice, event.startTick < start, event.endTick > end)
    cursor = end
  })
  if (cursor < measureEnd) xml += renderRest(measureEnd - cursor, voice)
  return xml
}

function renderRest(duration: number, voice: number) {
  return `      <note><rest/><duration>${duration}</duration><voice>${voice}</voice></note>\n`
}

function renderScoreNote(event: TickScoreEvent, duration: number, voice: number, tieStop: boolean, tieStart: boolean) {
  const pitch = midiPitch(event.pitch)
  const ties = `${tieStop ? '<tie type="stop"/>' : ''}${tieStart ? '<tie type="start"/>' : ''}`
  const tied = `${tieStop ? '<tied type="stop"/>' : ''}${tieStart ? '<tied type="start"/>' : ''}`
  return `      <note><pitch><step>${pitch.step}</step>${pitch.alter ? `<alter>${pitch.alter}</alter>` : ''}<octave>${pitch.octave}</octave></pitch><duration>${duration}</duration>${ties}<voice>${voice}</voice>${tied ? `<notations>${tied}</notations>` : ''}</note>\n`
}

function midiPitch(midi: number) {
  const pitchClasses = [
    ['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0],
    ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0],
  ] as const
  const clamped = Math.round(Math.min(127, Math.max(0, midi)))
  const [step, alter] = pitchClasses[clamped % 12]
  return { step, alter, octave: Math.floor(clamped / 12) - 1 }
}
