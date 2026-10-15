import { normalizeRhythmSettings, type RhythmPercussionSettings } from '../config/rhythmPercussion'

const SETTINGS_API_URL = '/api/rhythm-percussion-settings'
const SETTINGS_FILE_URL = '/config/rhythm-percussion-settings.json'

export async function loadRhythmPercussionSettings(): Promise<RhythmPercussionSettings | null> {
  for (const url of [SETTINGS_API_URL, SETTINGS_FILE_URL]) {
    try {
      const response = await fetch(url, { cache: 'no-store' })
      if (!response.ok) continue
      const value: unknown = await response.json()
      const settings = normalizeRhythmSettings(value)
      if (settings) return settings
    } catch {
      // The writable endpoint is intentionally optional on static deployments.
    }
  }
  return null
}

export async function saveRhythmPercussionSettings(settings: RhythmPercussionSettings) {
  const response = await fetch(SETTINGS_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Persist the complete settings object, including detection, calibration, velocity and sequencer fields.
    body: JSON.stringify(settings),
  })
  const payload: unknown = await response.json().catch(() => null)
  if (response.ok && typeof payload === 'object' && payload !== null && 'ok' in payload && payload.ok === true) return
  const message = typeof payload === 'object' && payload !== null && 'error' in payload && typeof payload.error === 'string'
    ? payload.error
    : '当前服务器不支持写入代码目录，请使用本地开发或预览服务。'
  throw new Error(message)
}
