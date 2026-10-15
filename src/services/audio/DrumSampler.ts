import { DRUM_SAMPLES } from '../../config/drumkit'

export interface SamplerStatus {
  state: 'idle' | 'loading' | 'ready' | 'suspended' | 'error'
  loaded: number
  enabled: boolean
  volume: number
  error: string | null
}
interface Voice { source: AudioBufferSourceNode; gain: GainNode; pitch: number }

export class DrumSampler {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private buffers = new Map<number, AudioBuffer>()
  private voices = new Set<Voice>()
  private listeners = new Set<(status: SamplerStatus) => void>()
  private loading: Promise<void> | null = null
  private controller: AbortController | null = null
  private disposed = false
  private status: SamplerStatus = { state: 'idle', loaded: 0, enabled: false, volume: 0.7, error: null }

  get snapshot() { return { ...this.status } }
  subscribe(listener: (status: SamplerStatus) => void) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  // Resume in the click handler before awaiting network work.
  async enable() {
    if (this.disposed) return
    try {
      if (!this.context) {
        this.context = new AudioContext({ latencyHint: 'interactive' })
        this.master = this.context.createGain()
        this.master.gain.value = this.status.volume
        const compressor = this.context.createDynamicsCompressor()
        compressor.threshold.value = -6
        compressor.knee.value = 3
        compressor.ratio.value = 12
        compressor.attack.value = 0.003
        compressor.release.value = 0.12
        this.master.connect(compressor).connect(this.context.destination)
        this.context.onstatechange = () => {
          if (this.disposed || this.status.state === 'loading' || this.status.state === 'error') return
          this.update({ state: this.context?.state === 'running' ? 'ready' : 'suspended' })
        }
      }
      const resumed = this.context.resume()
      this.update({ enabled: true, error: null })
      if (this.buffers.size !== DRUM_SAMPLES.length && !this.loading) {
        this.controller = new AbortController()
        this.update({ state: 'loading', loaded: 0 })
        this.loading = this.loadBuffers(this.context, this.controller.signal).finally(() => { this.loading = null })
      }
      await Promise.all([resumed, this.loading])
      if (!this.disposed) this.update({ state: this.context.state === 'running' ? 'ready' : 'suspended' })
    } catch (error) {
      this.controller?.abort()
      if (!this.disposed) {
        this.stopAll()
        this.update({ state: 'error', enabled: false, error: error instanceof Error ? error.message : '采样加载失败，请重试。' })
      }
      throw error
    }
  }
  setEnabled(enabled: boolean) {
    if (!enabled) this.stopAll()
    this.update({ enabled })
  }
  setVolume(volume: number) {
    const safeVolume = Math.max(0, Math.min(1, volume))
    this.master?.gain.setTargetAtTime(safeVolume, this.context?.currentTime ?? 0, 0.015)
    this.update({ volume: safeVolume })
  }
  trigger(pitch: number, velocity: number) {
    const buffer = this.buffers.get(pitch)
    const context = this.context
    if (!buffer || !context || !this.master || context.state !== 'running' || !this.status.enabled || velocity <= 0) return false
    // Preserve complete sample tails; closed hats choke open hats.
    if (pitch === 42 || pitch === 44) for (const voice of this.voices) { if (voice.pitch === 46) this.release(voice) }
    if (this.voices.size >= 64) this.release(this.voices.values().next().value!)
    const source = context.createBufferSource()
    const gain = context.createGain()
    source.buffer = buffer
    gain.gain.value = Math.min(127, velocity) / 127
    source.connect(gain).connect(this.master)
    const voice = { source, gain, pitch }
    this.voices.add(voice)
    source.onended = () => { this.voices.delete(voice); source.disconnect(); gain.disconnect() }
    source.start(context.currentTime)
    return true
  }
  stopAll() { for (const voice of this.voices) this.release(voice) }
  dispose() {
    this.disposed = true
    this.controller?.abort()
    this.stopAll()
    if (this.context) { this.context.onstatechange = null; void this.context.close() }
    this.buffers.clear()
    this.listeners.clear()
  }
  private release(voice: Voice) {
    if (!this.context || !this.voices.delete(voice)) return
    const now = this.context.currentTime
    voice.gain.gain.cancelScheduledValues(now)
    voice.gain.gain.setValueAtTime(voice.gain.gain.value, now)
    voice.gain.gain.linearRampToValueAtTime(0, now + 0.008)
    voice.source.stop(now + 0.01)
  }
  private async loadBuffers(context: AudioContext, signal: AbortSignal) {
    const loaded = await Promise.all(DRUM_SAMPLES.map(async sample => {
      const response = await fetch(sample.url, { signal })
      if (!response.ok) throw new Error(`采样 ${sample.fileName} 加载失败，请重试。`)
      const buffer = await context.decodeAudioData(await response.arrayBuffer())
      if (!this.disposed && !signal.aborted) this.update({ loaded: this.status.loaded + 1 })
      return [sample.pitch, buffer] as const
    }))
    if (!this.disposed && !signal.aborted) this.buffers = new Map(loaded)
  }
  private update(patch: Partial<SamplerStatus>) {
    this.status = { ...this.status, ...patch }
    this.listeners.forEach(listener => listener(this.snapshot))
  }
}
