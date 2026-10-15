import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import midiPackage from '@tonejs/midi'

const { Midi } = midiPackage

// Start `npm run preview` first, or set DANCE2MUSIC_URL to the local dev server.
const url = process.env.DANCE2MUSIC_URL ?? 'http://127.0.0.1:4174'
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true, args: [] })
const errors = []
const failures = []
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true })
// A fake output keeps validation from sending to physical MIDI devices.
await context.addInitScript(() => {
  window.__midiMessages = []
  window.__midiRequests = 0
  window.__audioProbe = { starts: [], contexts: [] }
  const NativeAudioContext = window.AudioContext
  window.AudioContext = class extends NativeAudioContext {
    constructor(...args) { super(...args); window.__audioProbe.contexts.push(this) }
    createBufferSource() {
      const source = super.createBufferSource()
      const start = source.start.bind(source)
      source.start = (...args) => {
        const pcm = source.buffer.getChannelData(0)
        let energy = 0
        for (let index = 0; index < pcm.length; index += 1) energy += pcm[index] * pcm[index]
        window.__audioProbe.starts.push({ duration: source.buffer.duration, energy })
        return start(...args)
      }
      return source
    }
  }
  const output = { id: 'test', name: 'Dance2Music test output', state: 'connected', async open() {}, async close() {}, send(bytes) { window.__midiMessages.push([...bytes]) } }
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => { window.__midiRequests++; return { outputs: new Map([[output.id, output]]), addEventListener() {} } } })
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
  assert.equal(await page.getByRole('combobox', { name: '测试视频', exact: true }).inputValue(), '/video/29034875649-1-192.mp4')
  assert.equal(await page.getByText('AirDJ', { exact: true }).count(), 0)
  assert.equal(await page.getByText('虚拟乐器', { exact: true }).count(), 0)
  await page.locator('.live-dot.is-live').waitFor({ timeout: 60000 })
  await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0)
  assert.equal(await page.getByRole('button', { name: '节奏鼓点', exact: true }).getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.rhythm-track').count(), 16)
  assert.equal(await page.evaluate(() => window.__midiRequests), 0, 'No MIDI permission request in the primary mode')
  assert.equal(await page.evaluate(() => window.__audioProbe.contexts.length), 0, 'Audio starts only after an explicit click')
  await page.locator('.sample-output-controls button').click()
  await page.locator('.sample-output-controls button[aria-pressed="true"]').waitFor()
  await page.getByRole('button', { name: '开始录制 MIDI', exact: true }).click()
  const initialStarts = await page.evaluate(() => window.__audioProbe.starts.length)
  await page.waitForFunction(count => window.__audioProbe.starts.length > count, initialStarts, { timeout: 30000 })
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: '停止录制 MIDI', exact: true }).click()
  const noOverflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Page must not overflow horizontally')
  await noOverflow()
  await page.screenshot({ path: 'screenshots/desktop-rhythm.png', fullPage: true })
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
  await page.locator('.rhythm-track').first().waitFor()
  const savedSettings = await (await page.request.get(`${url}/api/rhythm-percussion-settings`)).json()
  assert.equal(await page.locator('.rhythm-track-steps .rhythm-step-cell').count(), 16 * 32)
  assert.equal(await page.locator('.rhythm-sequencer-settings .parameter-control').nth(1).locator('input[type=number]').inputValue(), String(savedSettings.maxQueuedHits))
  const expectedWeights = savedSettings.instruments.map(instrument => instrument.steps[0] === 'C' ? null : instrument.probabilityFactor * (instrument.steps[0] === 'A' ? savedSettings.aProbabilityMultiplier : 1))
  const maxLogit = Math.max(...expectedWeights.filter(value => value !== null))
  const exponentialWeights = expectedWeights.map(value => value === null ? 0 : Math.exp(value - maxLogit))
  const total = exponentialWeights.reduce((sum, value) => sum + value, 0)
  await page.getByRole('button', { name: '查看概率分布', exact: true }).click()
  assert.equal(await page.locator('.step-probability-chart').count(), 32)
  const actualWeights = await page.locator('.step-probability-chart').first().locator('.probability-column').evaluateAll(bars => bars.map(bar => Number(bar.dataset.probability)))
  actualWeights.forEach((value, index) => assert.ok(Math.abs(value - (total ? exponentialWeights[index] / total : 0)) < 1e-10))
  const multiplierInput = page.locator('.rhythm-sequencer-settings .parameter-control').nth(3).locator('input[type=number]')
  await multiplierInput.fill(String(savedSettings.aProbabilityMultiplier === 5 ? 4 : savedSettings.aProbabilityMultiplier + 1))
  const changedWeights = await page.locator('.step-probability-chart').first().locator('.probability-column').evaluateAll(bars => bars.map(bar => Number(bar.dataset.probability)))
  assert.notDeepEqual(changedWeights, actualWeights, 'Probability view must update immediately with parameters')
  await multiplierInput.fill(String(savedSettings.aProbabilityMultiplier))
  await noOverflow()
  await page.locator('.rhythm-probabilities').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'screenshots/desktop-probabilities.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await noOverflow()
  await page.locator('.step-probability-chart').first().scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'screenshots/mobile-probabilities.png' })
  await page.getByRole('button', { name: '返回步进编辑', exact: true }).click()
  assert.equal(await page.locator('.rhythm-track').count(), 16)
  await page.setViewportSize({ width: 1600, height: 1000 })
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
  // Each button decodes and triggers its actual WAV through Web Audio.
  const previews = page.locator('.sample-preview')
  for (let index = 0; index < 16; index += 1) await previews.nth(index).click()
  assert.ok(await page.evaluate(() => window.__audioProbe.starts.every(sample => sample.energy > 0 && sample.duration > 0)))
  assert.equal(await page.evaluate(() => window.__audioProbe.contexts[0].state), 'running')
  await page.locator('.sample-output-controls button').click()
  const mutedStarts = await page.evaluate(() => window.__audioProbe.starts.length)
  await page.waitForTimeout(800)
  assert.equal(await page.evaluate(() => window.__audioProbe.starts.length), mutedStarts, 'Mute must stop new sample playback')
  await page.locator('.sample-output-controls button').click()
  await page.waitForFunction(count => window.__audioProbe.starts.length > count, mutedStarts, { timeout: 30000 })
  assert.equal(await page.evaluate(() => window.__midiRequests), 0)
  assert.equal(await page.evaluate(() => window.__midiMessages.length), 0, 'Rhythm must never transmit external MIDI')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => scrollTo(0, 0))
  await noOverflow()
  await page.screenshot({ path: 'screenshots/mobile-rhythm.png', fullPage: true })
  await page.getByRole('button', { name: '中国古典', exact: true }).click()
  await page.evaluate(() => scrollTo(0, 0))
  await page.screenshot({ path: 'screenshots/mobile-chinese.png', fullPage: true })
  await noOverflow()
  await page.getByRole('button', { name: '现代温柔', exact: true }).click()
  await page.getByRole('button', { name: '节奏鼓点', exact: true }).click()
  const select = page.getByRole('combobox', { name: '测试视频', exact: true })
  await select.selectOption({ index: 1 })
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0)
  await page.getByRole('button', { name: '切换到实时摄像头', exact: true }).click()
  await page.getByText(/摄像头权限被拒绝/).waitFor()
  await page.getByRole('button', { name: '使用测试视频', exact: true }).click()
  await select.waitFor()
  assert.deepEqual(errors, [], 'No browser exceptions')
  assert.deepEqual(failures, [], 'No missing local runtime assets')
  console.log(JSON.stringify({ result: 'passed', screenshots: 5, midiNotes: midiFile.tracks.reduce((total, track) => total + track.notes.length, 0), browserErrors: errors, missingAssets: failures, audioTriggers: await page.evaluate(() => window.__audioProbe.starts.length), tested: 'Real video -> pose -> sequencer -> Web Audio sample playback; 16 real WAVs; audio unlock/mute/resume; zero external MIDI; recordings/downloads; settings; desktop/mobile; alternate styles; camera denial recovery.' }, null, 2))
} finally {
  await browser.close()
}
