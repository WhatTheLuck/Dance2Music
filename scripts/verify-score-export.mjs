import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { buildQuantizedMusicXml, exportQuantizedScore } = await import(await bundleEntry('src/services/score/ScoreGuideService.ts'))
const events = [
  { pitch: 60, velocity: 100, channel: 0, startMs: 0, durationMs: 500 },
  { pitch: 64, velocity: 90, channel: 0, startMs: 0, durationMs: 2_500 },
  { pitch: 67, velocity: 80, channel: 1, startMs: 500, durationMs: 500 },
]
const xml = buildQuantizedMusicXml(events, 120)

assert.match(xml, /^<\?xml version="1\.0"/)
assert.match(xml, /<score-partwise version="4\.0">/)
assert.match(xml, /<part-name>Dance2Music Channel 1<\/part-name>/)
assert.match(xml, /<part-name>Dance2Music Channel 2<\/part-name>/)
assert.match(xml, /<backup><duration>16<\/duration><\/backup>/)
assert.match(xml, /<tie type="start"\/>/)
assert.match(xml, /<tie type="stop"\/>/)
assert.match(xml, /<step>C<\/step><octave>4<\/octave>/)
assert.match(xml, /<per-minute>120<\/per-minute>/)
assert.doesNotMatch(xml, /<velocity>/)
assert.equal((xml.match(/<score-part id=/g) ?? []).length, 2)
assert.equal((xml.match(/<part id=/g) ?? []).length, 2)

let downloaded = false
let downloadName = ''
globalThis.document = {
  createElement: () => ({
    click: () => { downloaded = true },
    set href(_value) {},
    set download(value) { downloadName = value },
  }),
}
await exportQuantizedScore({ toQuantizedEvents: () => events }, 120)
assert.equal(downloaded, true)
assert.equal(downloadName, 'dance2music-quantized.musicxml')
await assert.rejects(() => exportQuantizedScore({ toQuantizedEvents: () => [] }, 120), /没有可导出的音符/)

console.log('Browser-native MusicXML structure and click-to-download export passed.')

async function bundleEntry(entryPoint) {
  const result = await build({ entryPoints: [entryPoint], bundle: true, format: 'esm', platform: 'node', write: false })
  return `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`
}
