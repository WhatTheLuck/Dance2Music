import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { isRhythmPercussionSettings } from './src/config/rhythmPercussion'
const rhythmSettingsFile = fileURLToPath(new URL('./public/config/rhythm-percussion-settings.json', import.meta.url))
const rhythmSettingsEndpoint = '/api/rhythm-percussion-settings'
function rhythmSettingsPersistence(): Plugin {
  const register = (middlewares: Connect.Server) => {
    middlewares.use(rhythmSettingsEndpoint, async (request, response) => {
      response.setHeader('Content-Type', 'application/json; charset=utf-8')
      if (request.method === 'GET') {
        try {
          response.end(await readFile(rhythmSettingsFile, 'utf8'))
        } catch (error) {
          const code = error instanceof Error && 'code' in error ? error.code : undefined
          response.statusCode = code === 'ENOENT' ? 404 : 500
          response.end(JSON.stringify({ error: code === 'ENOENT' ? '尚未保存节奏打击参数。' : '读取节奏打击参数失败。' }))
        }
        return
      }
      if (request.method !== 'POST') {
        response.statusCode = 405
        response.setHeader('Allow', 'GET, POST')
        response.end(JSON.stringify({ error: '仅支持读取或保存节奏打击参数。' }))
        return
      }

      try {
        let body = ''
        for await (const chunk of request) {
          body += chunk
          if (body.length > 1_000_000) throw new Error('参数文件超过 1 MB。')
        }
        const value: unknown = JSON.parse(body)
        if (!isRhythmPercussionSettings(value)) throw new Error('节奏打击参数格式无效。')
        await mkdir(fileURLToPath(new URL('./public/config/', import.meta.url)), { recursive: true })
        await writeFile(rhythmSettingsFile, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
        response.end(JSON.stringify({ ok: true, path: 'public/config/rhythm-percussion-settings.json' }))
      } catch (error) {
        response.statusCode = 400
        response.end(JSON.stringify({ error: error instanceof Error ? error.message : '保存节奏打击参数失败。' }))
      }
    })
  }

  return {
    name: 'rhythm-settings-persistence',
    configureServer: (server) => register(server.middlewares),
    configurePreviewServer: (server) => register(server.middlewares),
  }
}
export default defineConfig({
  plugins: [react(), rhythmSettingsPersistence()],
  server: { port: 5174, strictPort: true },
  preview: { port: 4174, strictPort: true },
  build: { target: 'es2022', rollupOptions: { output: { manualChunks(id) {
    if (id.includes('@mediapipe/tasks-vision')) return 'vision-runtime'
    if (id.includes('/three/')) return 'graphics-runtime'
    if (id.includes('@tonejs/midi')) return 'midi-runtime'
  } } } },
})
