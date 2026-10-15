import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import midiPackage from '@tonejs/midi'

const { Midi } = midiPackage

// Start `npm run preview` first, or set DANCE2MUSIC_URL to the local dev server.
const url = process.env.DANCE2MUSIC_URL ?? 'http://127.0.0.1:4174'
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true, args: ['--autoplay-policy=no-user-gesture-required'] })
const errors = []
const failures = []
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true })
// A fake output keeps validation from sending to physical MIDI devices.
await context.addInitScript(() => {
  window.__midiMessages = []
  const output = { id: 'test', name: 'Dance2Music test output', state: 'connected', async open() {}, async close() {}, send(bytes) { window.__midiMessages.push([...bytes]) } }
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => ({ outputs: new Map([[output.id, output]]), addEventListener() {} }) })
  // Exercise the normal recovery UI without requesting access to a real camera.
  if (navigator.mediaDevices) Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => { throw new DOMException('Test camera denied', 'NotAllowedError') } })
})
const page = await context.newPage()
page.on('pageerror', error => errors.push(error.message))
page.on('response', response => { if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`) })
await mkdir('screenshots', { recursive: true })
try {
  await page.goto(url, { waitUntil: 'networkidle' })
  assert.match(await page.title(), /Dance2Music/)
  assert.equal(await page.getByText('AirDJ', { exact: true }).count(), 0)
  assert.equal(await page.getByText('虚拟乐器', { exact: true }).count(), 0)
  await page.locator('.live-dot.is-live').waitFor({ timeout: 60000 })
  await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0)
  await page.waitForFunction(() => window.__midiMessages.some(bytes => (bytes[0] & 0xf0) === 0x90 && bytes[1] >= 36 && bytes[2] > 0), null, { timeout: 30000 })
  const noOverflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Page must not overflow horizontally')
  await noOverflow()
  await page.screenshot({ path: 'screenshots/desktop-chinese.png' })
  await page.getByRole('button', { name: '现代温柔', exact: true }).click()
  await page.getByRole('button', { name: '开始录制 MIDI', exact: true }).click()
  await page.waitForFunction(() => window.__midiMessages.some(bytes => bytes[0] === 0x97 && bytes[1] >= 48 && bytes[2] > 0), null, { timeout: 30000 })
  await page.waitForTimeout(1800)
  await page.getByRole('button', { name: '停止录制 MIDI', exact: true }).click()
  await page.screenshot({ path: 'screenshots/desktop-modern.png' })
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载 MIDI 录制', exact: true }).click()
  const download = await downloadPromise
  const midiFile = new Midi(await readFile(await download.path()))
  assert.ok(midiFile.tracks.some(track => track.notes.length > 0), 'Downloaded MIDI must include real video-driven notes')
  assert.match(download.suggestedFilename(), /^dance2music-.*\.mid$/)
  const xmlPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '五线谱', exact: true }).click()
  const xmlDownload = await xmlPromise
  assert.match(await readFile(await xmlDownload.path(), 'utf8'), /<score-partwise/)
  await page.getByRole('button', { name: '节奏打击', exact: true }).click()
  await page.locator('.rhythm-track').first().waitFor()
  const savedSettings = await (await page.request.get(`${url}/api/rhythm-percussion-settings`)).json()
  assert.equal(await page.locator('.rhythm-track-steps .rhythm-step-cell').count(), 15 * 32)
  const step = page.locator('.rhythm-track-steps .rhythm-step-cell').first()
  const before = await step.getAttribute('aria-label')
  await step.click()
  assert.notEqual(await step.getAttribute('aria-label'), before)
  await step.click()
  await step.click() // Restore original state without persisting test edits.
  const saveResponse = page.waitForResponse(response => response.url().endsWith('/api/rhythm-percussion-settings') && response.request().method() === 'POST')
  await page.getByRole('button', { name: '保存全部参数', exact: true }).click()
  assert.equal((await saveResponse).status(), 200)
  assert.deepEqual(await (await page.request.get(`${url}/api/rhythm-percussion-settings`)).json(), savedSettings)
  await noOverflow()
  await page.screenshot({ path: 'screenshots/desktop-rhythm.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => scrollTo(0, 0))
  await noOverflow()
  await page.screenshot({ path: 'screenshots/mobile-rhythm.png', fullPage: true })
  await page.getByRole('button', { name: '中国古典', exact: true }).click()
  await page.evaluate(() => scrollTo(0, 0))
  await page.screenshot({ path: 'screenshots/mobile-chinese.png', fullPage: true })
  await noOverflow()
  const select = page.getByRole('combobox', { name: '测试视频', exact: true })
  await select.selectOption({ index: 1 })
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0)
  await page.getByRole('button', { name: '切换到实时摄像头', exact: true }).click()
  await page.getByText(/摄像头权限被拒绝/).waitFor()
  await page.getByRole('button', { name: '使用测试视频', exact: true }).click()
  await select.waitFor()
  assert.deepEqual(errors, [], 'No browser exceptions')
  assert.deepEqual(failures, [], 'No missing local runtime assets')
  console.log(JSON.stringify({ result: 'passed', screenshots: 5, midiNotes: midiFile.tracks.reduce((total, track) => total + track.notes.length, 0), browserErrors: errors, missingAssets: failures, tested: 'Real local video, MediaPipe pose, three styles, recording, MIDI/MusicXML download, sequencer editing, video switch, camera denial recovery, desktop/mobile layout. MIDI output is simulated.' }, null, 2))
} finally {
  await browser.close()
}
