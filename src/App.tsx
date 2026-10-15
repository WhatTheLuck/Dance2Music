import { Aperture, Camera, CheckCircle, Cpu, DownloadSimple, FloppyDisk, MusicNote, Pause, Play, Record, SlidersHorizontal, SpeakerHigh, SpeakerSlash, Stop, Usb, VideoCamera, Warning, Waveform } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { PerformanceStage, type RuntimeStatus } from './components/PerformanceStage'
import { RhythmProbabilityHistograms } from './components/RhythmProbabilityHistograms'
import savedRhythmSettings from '../public/config/rhythm-percussion-settings.json'
import { CAMERA_RESOLUTION_PRESETS, DEFAULT_CAMERA_RESOLUTION, type CameraResolution } from './config/camera'
import { DEFAULT_DANCE_SETTINGS, type DanceSettings } from './config/dance'
import { DEFAULT_RHYTHM_PERCUSSION_SETTINGS, normalizeRhythmSettings, RHYTHM_LIMBS, RHYTHM_STEP_COUNT, type RhythmInstrumentRule, type RhythmPercussionSettings, type RhythmStepState } from './config/rhythmPercussion'
import { DRUM_SAMPLES, drumSampleForPitch } from './config/drumkit'
import { DrumSampler } from './services/audio/DrumSampler'
import { DANCE_VOICE_RANGES, midiNoteName } from './config/midi'
import { DEFAULT_TEST_VIDEO_URL, TEST_VIDEOS } from './config/testVideos'
import { MidiService, type MidiOutputOption } from './services/midi/MidiService'
import { loadRhythmPercussionSettings, saveRhythmPercussionSettings } from './services/rhythmPercussionSettings'
import { exportQuantizedScore } from './services/score/ScoreGuideService'
import { INFERENCE_QUALITY_PRESETS, type InferenceQuality } from './services/tracking/MediaPipeTracker'
import type { DanceStyle, EngineMetrics, MidiSignal, MidiRecordingSnapshot, PerformancePulse, RecordedTake, VideoSource } from './types/performance'
const DEFAULT_METRICS: EngineMetrics = {
  primary: { label: '等待识别', value: '待机' },
  secondary: { label: '动作', value: '待机' },
  gesture: '进入画面，开始演奏',
}
const DEFAULT_RUNTIME: RuntimeStatus = {
  tracker: 'loading',
  delegate: 'GPU',
  renderFps: 0,
  inferenceFps: 0,
  inferenceMs: 0,
  inferenceWidth: 384,
  inferenceHeight: 216,
  videoWidth: 0,
  videoHeight: 0,
  hands: 0,
  pose: false,
  sourceError: null,
  cameraDevices: [],
  activeCameraId: null,
}
const EMPTY_RECORDING_SNAPSHOT: MidiRecordingSnapshot = { elapsedMs: 0, capturedAt: 0, notes: [] }
const NOTIFICATION_DURATION_MS = 5_000
export default function App() {
  const midi = useMemo(() => new MidiService(), [])
  const sampler = useMemo(() => new DrumSampler(), [])
  const [samplerStatus, setSamplerStatus] = useState(sampler.snapshot)
  const [danceStyle, setDanceStyle] = useState<DanceStyle>('rhythm')
  const [danceSettings, setDanceSettings] = useState<DanceSettings>({ ...DEFAULT_DANCE_SETTINGS })
  const [rhythmSettings, setRhythmSettings] = useState<RhythmPercussionSettings>(() => structuredClone(normalizeRhythmSettings(savedRhythmSettings) ?? DEFAULT_RHYTHM_PERCUSSION_SETTINGS))
  const [rhythmSettingsLoaded, setRhythmSettingsLoaded] = useState(false)
  const [rhythmSettingsSaving, setRhythmSettingsSaving] = useState(false)
  const [source, setSource] = useState<VideoSource>('demo')
  const [cameraId, setCameraId] = useState('')
  const [cameraResolution, setCameraResolution] = useState<CameraResolution>(DEFAULT_CAMERA_RESOLUTION)
  const [testVideoUrl, setTestVideoUrl] = useState(DEFAULT_TEST_VIDEO_URL)
  const [inferenceQuality, setInferenceQuality] = useState<InferenceQuality>('low')
  const [metrics, setMetrics] = useState(DEFAULT_METRICS)
  const [runtime, setRuntime] = useState(DEFAULT_RUNTIME)
  const [midiConnected, setMidiConnected] = useState(false)
  const [midiOutputs, setMidiOutputs] = useState<MidiOutputOption[]>([])
  const [midiOutputId, setMidiOutputId] = useState('')
  const [recording, setRecording] = useState(false)
  const [take, setTake] = useState<RecordedTake | null>(null)
  const [recordingSnapshot, setRecordingSnapshot] = useState<MidiRecordingSnapshot>(EMPTY_RECORDING_SNAPSHOT)
  const [pianoRollSnapshot, setPianoRollSnapshot] = useState<MidiRecordingSnapshot>(EMPTY_RECORDING_SNAPSHOT)
  const [signals, setSignals] = useState<MidiSignal[]>([])
  const [pulses, setPulses] = useState<PerformancePulse[]>([])
  const [showMidiSignals, setShowMidiSignals] = useState(false)
  const [showPianoRoll, setShowPianoRoll] = useState(true)
  const [midiSendingEnabled, setMidiSendingEnabled] = useState(true)
  const [bpm, setBpm] = useState(60)
  const [toast, setToast] = useState<string | null>(null)
  const [dismissedSourceError, setDismissedSourceError] = useState<string | null>(null)
  const [audioName, setAudioName] = useState('guitar.WAV · 参考伴奏')
  const [audioPlaying, setAudioPlaying] = useState(false)
  const audioInputRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const audioUrlRef = useRef<string | null>(null)
  const runtimeSourceErrorRef = useRef<string | null>(null)
  const visibleSourceError = runtime.sourceError === dismissedSourceError ? null : runtime.sourceError
  const notificationMessage = visibleSourceError ?? toast
  const danceAudio = useMemo(() => ({
    hasSource: () => Boolean(audioRef.current?.src),
    play: () => {
      const audio = audioRef.current
      if (!audio?.src || !audio.paused) return
      void audio.play().then(() => setAudioPlaying(true)).catch(() => undefined)
    },
    pause: () => {
      const audio = audioRef.current
      if (!audio || audio.paused) return
      audio.pause()
      setAudioPlaying(false)
    },
  }), [])

  useEffect(() => {
    let cancelled = false
    void loadRhythmPercussionSettings().then((savedSettings) => {
      if (cancelled) return
      if (savedSettings) {
        setRhythmSettings(savedSettings)
        setToast('已从代码目录加载节奏打击参数。')
      }
      setRhythmSettingsLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const saveRhythmSettings = useCallback(async () => {
    setRhythmSettingsSaving(true)
    try {
      await saveRhythmPercussionSettings(rhythmSettings)
      setToast('全部节奏打击参数已保存到 public/config/rhythm-percussion-settings.json。')
    } catch (error) {
      setToast(error instanceof Error ? error.message : '保存节奏打击参数失败。')
    } finally {
      setRhythmSettingsSaving(false)
    }
  }, [rhythmSettings])

  useEffect(() => sampler.subscribe(setSamplerStatus), [sampler])
  useEffect(() => {
    midi.setHardwareOutputEnabled(danceStyle !== 'rhythm')
    sampler.stopAll()
  }, [danceStyle, midi, sampler])
  useEffect(() => () => sampler.dispose(), [sampler])

  const toggleSampler = async () => {
    if (samplerStatus.enabled && samplerStatus.state === 'ready') { sampler.setEnabled(false); return }
    try { await sampler.enable() } catch { setToast('采样加载或播放失败，请点击启用声音重试。') }
  }
  const previewSample = async (pitch: number) => {
    try {
      await sampler.enable()
      sampler.trigger(pitch, 100)
    } catch { setToast('采样试听失败，请点击启用声音重试。') }
  }
  const soundEnabled = danceStyle === 'rhythm' ? samplerStatus.enabled && samplerStatus.state === 'ready' : midiSendingEnabled
  const soundLabel = danceStyle === 'rhythm' ? soundEnabled ? '关闭声音' : '启用声音' : midiSendingEnabled ? '关闭 MIDI 发送' : '开启 MIDI 发送'

  useEffect(() => midi.subscribe((signal) => {
    if (danceStyle === 'rhythm' && signal.type === 'noteOn' && signal.data2 > 0) sampler.trigger(signal.data1, signal.data2)
    if (showMidiSignals) setSignals((current) => [signal, ...current].slice(0, 8))
  }), [danceStyle, midi, sampler, showMidiSignals])
  useEffect(() => () => {
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current)
    midi.allNotesOff()
  }, [midi])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), NOTIFICATION_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!runtime.sourceError || runtime.sourceError === dismissedSourceError) return
    const sourceError = runtime.sourceError
    const timer = window.setTimeout(() => setDismissedSourceError(sourceError), NOTIFICATION_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [dismissedSourceError, runtime.sourceError])

  useEffect(() => {
    if (!recording) return
    const refreshSnapshot = () => setRecordingSnapshot(midi.recorder.snapshot())
    const safeBpm = Math.min(240, Math.max(40, bpm || 60))
    const segmentDurationMs = (60_000 / safeBpm) * PIANO_ROLL_BEATS
    let boundaryTimer = 0
    const scheduleBoundaryRefresh = () => {
      const elapsedMs = midi.recorder.snapshot().elapsedMs
      const untilNextSegment = segmentDurationMs - (elapsedMs % segmentDurationMs)
      boundaryTimer = window.setTimeout(() => {
        refreshSnapshot()
        scheduleBoundaryRefresh()
      }, untilNextSegment + 1)
    }
    refreshSnapshot()
    scheduleBoundaryRefresh()
    const snapshotTimer = window.setInterval(refreshSnapshot, 250)
    return () => {
      window.clearInterval(snapshotTimer)
      window.clearTimeout(boundaryTimer)
    }
  }, [bpm, midi, recording])

  useEffect(() => {
    midi.pianoRoll.start()
    return () => {
      if (midi.pianoRoll.isRecording) midi.pianoRoll.stop()
    }
  }, [midi])

  useEffect(() => {
    if (!showPianoRoll) return
    const refreshSnapshot = () => setPianoRollSnapshot(midi.pianoRoll.snapshot())
    refreshSnapshot()
    const snapshotTimer = window.setInterval(refreshSnapshot, 250)
    return () => window.clearInterval(snapshotTimer)
  }, [midi, showPianoRoll])

  const syncMidiState = useCallback(() => {
    const outputs = midi.outputOptions
    setMidiConnected(midi.connected)
    setMidiOutputs(outputs)
    setMidiOutputId((current) => {
      if (midi.outputId) return midi.outputId
      if (outputs.some((output) => output.id === current)) return current
      return outputs[0]?.id ?? ''
    })
  }, [midi])

  useEffect(() => {
    const unsubscribe = midi.subscribeConnection(syncMidiState)
    return unsubscribe
  }, [midi, syncMidiState])

  const connectMidi = useCallback(async (outputId?: string) => {
    const connected = await midi.connect(outputId || midiOutputId || undefined)
    syncMidiState()
    setMidiConnected(connected)
    setToast(connected ? `已连接 ${midi.outputName}` : midi.error)
  }, [midi, midiOutputId, syncMidiState])

  const toggleMidiConnection = useCallback(async () => {
    if (!midi.connected) {
      await connectMidi(midiOutputId)
      return
    }
    const outputName = midi.outputName
    await midi.disconnect()
    setMidiConnected(false)
    setToast(`已停止伴奏和 MIDI 音符，并断开 ${outputName}`)
  }, [connectMidi, midi, midiOutputId])

  const selectMidiOutput = useCallback(async (outputId: string) => {
    setMidiOutputId(outputId)
    const connected = await midi.selectOutput(outputId)
    syncMidiState()
    setToast(connected ? `MIDI 输出已切换到 ${midi.outputName}` : midi.error)
  }, [midi, syncMidiState])


  const startRecording = useCallback((message = 'MIDI 录制开始。') => {
    midi.recorder.start()
    setTake(null)
    setRecordingSnapshot(midi.recorder.snapshot())
    setRecording(true)
    setToast(message)
  }, [midi])

  const stopRecording = useCallback(() => {
    const stoppedTake = midi.recorder.stop()
    setTake(stoppedTake)
    setRecordingSnapshot(midi.recorder.snapshot())
    setRecording(false)
    setToast('录制已停止，可以下载 MIDI 或量化为 MusicXML。')
  }, [midi])

  const toggleRecording = () => {
    if (recording) stopRecording()
    else startRecording()
  }
  const toggleMidiSending = () => {
    const nextEnabled = !midiSendingEnabled
    midi.setSendingEnabled(nextEnabled)
    setMidiSendingEnabled(nextEnabled)
    setToast(nextEnabled ? 'MIDI 发送已开启，端口状态已复位。' : 'MIDI 发送已关闭，伴奏和音符已复位。')
  }

  const handleAudio = (file: File | undefined) => {
    if (!file || !audioRef.current) return
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current)
    const url = URL.createObjectURL(file)
    audioUrlRef.current = url
    audioRef.current.src = url
    setAudioName(file.name)
    setAudioPlaying(false)
  }

  const toggleAudio = async () => {
    if (!audioRef.current?.src) {
      audioInputRef.current?.click()
      return
    }
    try {
      if (audioRef.current.paused) await audioRef.current.play()
      else audioRef.current.pause()
      setAudioPlaying(!audioRef.current.paused)
    } catch {
      setAudioPlaying(false)
      setToast('伴奏播放失败，请重新选择音频。')
    }
  }

  const exportScore = async () => {
    try {
      await exportQuantizedScore(midi.recorder, bpm)
      setToast('量化 MusicXML 已导出。')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'MusicXML 导出失败。')
    }
  }

  const onPulse = useCallback((pulse: Omit<PerformancePulse, 'id' | 'createdAt'>) => {
    if (!showMidiSignals) return
    setPulses((current) => [{ ...pulse, id: performance.now(), createdAt: performance.now() }, ...current].slice(0, 5))
  }, [showMidiSignals])

  const onRuntime = useCallback((status: RuntimeStatus) => {
    if (status.sourceError && status.sourceError !== runtimeSourceErrorRef.current) setDismissedSourceError(null)
    runtimeSourceErrorRef.current = status.sourceError
    setRuntime(status)
  }, [])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || (event.target instanceof Element && event.target.closest('input, select, textarea, button, [contenteditable]'))) return
      if (event.code === 'Space') { event.preventDefault(); void toggleAudio().catch(() => setToast('伴奏播放失败，请重新选择音频。')) }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  })
  const selectedCameraId = cameraId || runtime.activeCameraId || runtime.cameraDevices[0]?.deviceId || ''
  const selectedTestVideo = TEST_VIDEOS.find((video) => video.url === testVideoUrl) ?? TEST_VIDEOS[0]
  return (
    <main className={`app-shell has-signal-ribbon${danceStyle === 'rhythm' ? ' has-rhythm-config' : ''}`}>
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><Aperture size={20} weight="duotone" /></div>
          <div>
            <strong>DANCE2MUSIC</strong>
            <span>Motion to Rhythm</span>
          </div>
        </div>

        <div className="dance-brand-caption">节奏鼓点 · 身体打击乐</div>

        <div className="top-actions">
          {source === 'camera' && (
            <label className="camera-device-control" title="当前检测到的摄像头设备">
              <Camera size={17} />
              <select
                aria-label="摄像头设备"
                value={selectedCameraId}
                disabled={!runtime.cameraDevices.length}
                onChange={(event) => setCameraId(event.target.value)}
              >
                {!runtime.cameraDevices.length && <option value="">未检测到摄像头</option>}
                {runtime.cameraDevices.map((device) => (
                  <option key={device.deviceId || device.label} value={device.deviceId}>{device.label}</option>
                ))}
              </select>
            </label>
          )}
          {source === 'demo' && (
            <label className="camera-device-control test-video-control" title={selectedTestVideo.fileName}>
              <VideoCamera size={17} />
              <select
                aria-label="测试视频"
                value={testVideoUrl}
                onChange={(event) => setTestVideoUrl(event.target.value)}
              >
                {TEST_VIDEOS.map((video) => (
                  <option key={video.url} value={video.url}>{video.label} · {video.fileName}</option>
                ))}
              </select>
            </label>
          )}
          {danceStyle !== 'rhythm' && (
          <label className="camera-device-control midi-port-control" title="选择 MIDI 输出端口">
            <Usb size={17} />
            <select
              aria-label="MIDI 输出端口"
              value={midiOutputId}
              disabled={!midiOutputs.length}
              onChange={(event) => void selectMidiOutput(event.target.value)}
            >
              {!midiOutputs.length && <option value="">未检测到 MIDI 输出</option>}
              {midiOutputs.map((output) => (
                <option key={output.id} value={output.id}>{output.name}</option>
              ))}
            </select>
          </label>
          )}
          <button
            className="source-button"
            onClick={() => setSource(source === 'camera' ? 'demo' : 'camera')}
            aria-label={source === 'camera' ? '切换到测试视频' : '切换到实时摄像头'}
            title={source === 'camera' ? '切换到测试视频' : '切换到实时摄像头'}
          >
            {source === 'camera' ? <VideoCamera size={17} /> : <Camera size={17} />}
            {source === 'camera' ? '测试视频' : '实时摄像头'}
          </button>
          {danceStyle === 'rhythm' ? (
            <div className="sample-output-controls">
              <label className="sample-volume"><SpeakerHigh size={17} /><input aria-label="采样音量" type="range" min="0" max="100" value={Math.round(samplerStatus.volume * 100)} onChange={(event) => sampler.setVolume(Number(event.target.value) / 100)} /></label>
              <button className={soundEnabled ? 'midi-button is-connected' : 'midi-button sample-enable'} onClick={() => void toggleSampler()} disabled={samplerStatus.state === 'loading'} aria-label={soundLabel} aria-pressed={soundEnabled}>
                <SpeakerHigh size={17} />{samplerStatus.state === 'loading' ? '加载 ' + samplerStatus.loaded + '/16' : soundLabel}
              </button>
            </div>
          ) : (
          <button
            className={midiConnected ? 'midi-button is-connected' : 'midi-button'}
            onClick={toggleMidiConnection}
            aria-label={midiConnected ? '断开 MIDI' : '连接 MIDI'}
            title={midiConnected ? '点击关闭所有效果器和音符并断开 MIDI' : '连接 MIDI'}
          >
            <Usb size={17} />
            {midiConnected ? '断开 MIDI' : '连接 MIDI'}
          </button>
          )}
        </div>
      </header>

      <section className="performance-layout">
        <aside className="transport-rail" aria-label="表演控制">
          <div className="rail-group">
            <button
              className={showPianoRoll ? 'rail-button rail-button-primary' : 'rail-button'}
              onClick={() => setShowPianoRoll((visible) => !visible)}
              title={showPianoRoll ? '隐藏钢琴卷帘' : '显示钢琴卷帘'}
              aria-label={showPianoRoll ? '隐藏钢琴卷帘' : '显示钢琴卷帘'}
              aria-pressed={showPianoRoll}
            >
              <Play size={20} weight="fill" />
            </button>
            <button
              className={soundEnabled ? 'rail-button is-enabled' : 'rail-button'}
              onClick={() => danceStyle === 'rhythm' ? void toggleSampler() : toggleMidiSending()}
              title={soundLabel}
              aria-label={soundLabel}
              aria-pressed={soundEnabled}
              disabled={danceStyle === 'rhythm' && samplerStatus.state === 'loading'}
            >
              {soundEnabled ? <SpeakerHigh size={20} weight="fill" /> : <SpeakerSlash size={20} />}
            </button>
            <button
              className={recording ? 'rail-button rail-record-button is-recording' : 'rail-button rail-record-button'}
              onClick={toggleRecording}
              title={recording ? '停止录制 MIDI' : '开始录制 MIDI'}
              aria-label={recording ? '停止录制 MIDI' : '开始录制 MIDI'}
              aria-pressed={recording}
            >
              {recording ? <Stop size={18} weight="fill" /> : <Record size={20} weight="fill" />}
            </button>
          </div>
          <div className="rail-spacer" />
          <span className="rail-key">D</span>
        </aside>

        <section className="stage-column">
          <div className="stage-meta">
            <div>
              <span className={runtime.tracker === 'ready' ? 'live-dot is-live' : 'live-dot'} />
              {source === 'camera' ? `CAMERA LIVE · ${runtime.cameraDevices.length} DEVICE${runtime.cameraDevices.length === 1 ? '' : 'S'}${runtime.videoWidth ? ` · ${runtime.videoWidth}×${runtime.videoHeight}` : ''}` : `VIDEO TEST · ${selectedTestVideo.label.toUpperCase()}`}
            </div>
            <div className="stage-readouts">
              <span>{Math.round(runtime.renderFps)} FPS</span>
              <span>{runtime.inferenceFps.toFixed(0)} INFERENCE</span>
              <label className="resolution-badge" title="切换实时摄像头画面的采集与显示分辨率">
                <span>画面</span>
                <select
                  aria-label="实时画面分辨率"
                  value={cameraResolution}
                  disabled={source !== 'camera'}
                  onChange={(event) => setCameraResolution(event.target.value as CameraResolution)}
                >
                  {(Object.entries(CAMERA_RESOLUTION_PRESETS) as Array<[CameraResolution, typeof CAMERA_RESOLUTION_PRESETS[CameraResolution]]>).map(([resolution, preset]) => (
                    <option key={resolution} value={resolution}>{preset.shortLabel} · {preset.width}×{preset.height}</option>
                  ))}
                </select>
              </label>
              <label className={`compute-badge is-${runtime.delegate.toLowerCase()}`} title={`MediaPipe 当前使用 ${runtime.delegate} 推理`}>
                <span>识别：{runtime.delegate}</span>
                <select
                  aria-label="识别图像画质"
                  value={inferenceQuality}
                  onChange={(event) => setInferenceQuality(event.target.value as InferenceQuality)}
                >
                  {(Object.entries(INFERENCE_QUALITY_PRESETS) as Array<[InferenceQuality, typeof INFERENCE_QUALITY_PRESETS[InferenceQuality]]>).map(([quality, preset]) => (
                    <option key={quality} value={quality}>{preset.label} {preset.width}×{preset.height}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <PerformanceStage
            danceStyle={danceStyle} danceSettings={danceSettings} rhythmSettings={rhythmSettings}
            source={source} cameraId={cameraId} cameraResolution={cameraResolution}
            testVideoUrl={testVideoUrl} inferenceQuality={inferenceQuality}
            midi={midi} danceAudio={danceAudio} onMetrics={setMetrics} onRuntime={onRuntime} onPulse={onPulse}
          />
          <div className="gesture-caption">
            <Waveform size={18} weight="duotone" />
            <span>{metrics.gesture}</span>
            <div className="gesture-level"><i style={{ transform: `scaleX(${Math.min(1, (runtime.hands * 44 + (runtime.pose ? 58 : 0)) / 100)})` }} /></div>
          </div>
          {showPianoRoll && <MidiPianoRoll snapshot={pianoRollSnapshot} recording={recording} danceStyle={danceStyle} bpm={bpm} />}

        </section>

        <aside className="workbench">
          <div className="workbench-header">
            <div>
              <h1>{danceStyle === 'rhythm' ? '节奏鼓点' : '舞蹈生成音乐'}</h1>
            </div>
            <SlidersHorizontal size={21} />
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key="dance-settings"
              className="workbench-content"
              initial={{ opacity: 0, filter: 'blur(6px)', y: 8 }}
              animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
              exit={{ opacity: 0, filter: 'blur(6px)', y: -6 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            >
                {danceStyle === 'rhythm' && <div className="sample-status" role="status"><SpeakerHigh size={18} /><span>{samplerStatus.error ?? (soundEnabled ? 'Planet Kit · 16 个采样已就绪，动作即可发声。' : samplerStatus.state === 'loading' ? '正在加载采样…' : samplerStatus.state === 'suspended' && samplerStatus.enabled ? '音频已暂停，点击启用声音继续。' : '点击顶部“启用声音”，或点击下方音色试听。')}</span></div>}
              <DancePanel
                  style={danceStyle}
                  setStyle={(style) => {
                    setDanceStyle(style)
                    setShowPianoRoll(true)
                  }}
                  settings={danceSettings}
                  setSettings={setDanceSettings}
                  rhythmSettings={rhythmSettings}
                  setRhythmSettings={setRhythmSettings}
                  metrics={metrics}
                  audioName={audioName}
                  audioPlaying={audioPlaying}
                  toggleAudio={toggleAudio}
                  openAudio={() => audioInputRef.current?.click()}
                />
            </motion.div>
          </AnimatePresence>

        </aside>
      </section>

      {danceStyle === 'rhythm' && (
        <RhythmPercussionSequencer
          settings={rhythmSettings}
          setSettings={setRhythmSettings}
          currentStep={metrics.sequencerStep ?? -1}
          sequencerHit={metrics.sequencerHit}
          settingsLoaded={rhythmSettingsLoaded}
          saving={rhythmSettingsSaving}
          onSave={saveRhythmSettings}
          onPreview={(pitch) => void previewSample(pitch)}
        />
      )}

      <section className="record-dock" aria-label="MIDI 录制">
        <div className="record-dock-summary">
          <span>{recording ? '正在捕获 MIDI' : take ? `${take.noteCount} 个音符` : '尚无录制'}</span>
          <strong>{formatRecordingTime(recording ? recordingSnapshot.elapsedMs : take?.durationMs ?? 0)}</strong>
        </div>
        <label className="bpm-control record-dock-bpm">
          <span>卷帘 / 量化 BPM</span>
          <input aria-label="卷帘与量化 BPM" type="number" min="40" max="240" value={bpm} onChange={(event) => setBpm(clampNumber(Number(event.target.value), 40, 240, 60))} />
        </label>
        <div className="record-actions">
          <button onClick={exportScore} disabled={!take}><MusicNote size={17} /> 五线谱</button>
        </div>
      </section>

      <footer className={showMidiSignals ? 'signal-ribbon' : 'signal-ribbon is-collapsed'}>
        {showMidiSignals && (
          <>
            <div className="signal-title">
              <span>{danceStyle === 'rhythm' ? 'SAMPLE EVENTS' : 'MIDI SIGNAL'}</span>
              <strong>{danceStyle === 'rhythm' ? 'PLANET KIT · AUDIO' : midiConnected ? midi.outputName : 'VISUAL PREVIEW'}</strong>
            </div>
            <div className="signal-stream" aria-label={danceStyle === 'rhythm' ? '最近的采样触发' : '最近的 MIDI 信号'}>
              {signals.length ? signals.map((signal, index) => (
                <motion.span key={`${signal.timestamp}-${signal.type}-${signal.channel}-${signal.data1}-${index}`} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}>
                  <i className={signal.type === 'noteOn' ? 'signal-note' : ''} />
                  CH {signal.channel + 1}
                  <b>{signal.label ?? `${signal.data1}:${signal.data2}`}</b>
                </motion.span>
              )) : <span className="signal-empty">等待动作信号</span>}
            </div>
            <div className="pulse-stack">
              {pulses.slice(0, 3).map((pulse, index) => <span key={`${pulse.id}-${index}`}>{pulse.label}</span>)}
            </div>
          </>
        )}
        <button
          className="midi-download-button"
          onClick={() => midi.recorder.download()}
          disabled={!take}
          title={take ? '下载 MIDI 录制' : '完成录制后可下载 MIDI'}
          aria-label={take ? '下载 MIDI 录制' : '暂无可下载的 MIDI 录制'}
        >
          <DownloadSimple size={17} />
          <span>下载 MIDI</span>
        </button>
        <button
          className={showMidiSignals ? 'signal-toggle-button is-active' : 'signal-toggle-button'}
          aria-pressed={showMidiSignals}
          onClick={() => setShowMidiSignals((visible) => !visible)}
        >
          <Waveform size={17} />
          {danceStyle === 'rhythm' ? showMidiSignals ? '隐藏触发记录' : '显示触发记录' : showMidiSignals ? '隐藏 MIDI 消息' : '显示 MIDI 消息'}
        </button>
      </footer>

      <input ref={audioInputRef} className="sr-only" type="file" accept="audio/*" onChange={(event) => handleAudio(event.target.files?.[0])} />
      <audio ref={audioRef} src="/audio/guitar.WAV" preload="metadata" onEnded={() => setAudioPlaying(false)} />

      <AnimatePresence>
        {notificationMessage && (
          <motion.div
            key={notificationMessage}
            className="toast"
            role={visibleSourceError || midi.error ? 'alert' : 'status'}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
          >
            {visibleSourceError || midi.error ? <Warning size={19} /> : <CheckCircle size={19} />}
            <span>{notificationMessage}</span>
            {visibleSourceError
              ? <button onClick={() => { setDismissedSourceError(visibleSourceError); setSource('demo') }}>使用测试视频</button>
              : <button aria-label="关闭提示" onClick={() => setToast(null)}>关闭</button>}
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  )
}

interface DancePanelProps {
  style: DanceStyle
  setStyle: (style: DanceStyle) => void
  settings: DanceSettings
  setSettings: Dispatch<SetStateAction<DanceSettings>>
  rhythmSettings: RhythmPercussionSettings
  setRhythmSettings: Dispatch<SetStateAction<RhythmPercussionSettings>>
  metrics: EngineMetrics
  audioName: string
  audioPlaying: boolean
  toggleAudio: () => void
  openAudio: () => void
}

function DancePanel(props: DancePanelProps) {
  const styleLabel = props.style === 'chinese' ? '中国古典' : props.style === 'modern' ? '现代温柔' : '节奏鼓点'
  return (
    <>
      <div className="instrument-mode-control">
        <div className="control-caption"><span>生成模式</span><b>{styleLabel}</b></div>
        <SegmentedControl
          options={[["节奏鼓点", "rhythm"], ["中国古典", "chinese"], ["现代温柔", "modern"]]}
          value={props.style}
          onChange={props.setStyle}
        />
        <small className="mode-note">{props.style === 'chinese' ? '太鼓 Pattern · 古筝 · 萧' : props.style === 'modern' ? '音频 2 · CH1 CC103 · 大提琴' : '四肢运动曲线 · 32 Step 量化 · Planet Kit 采样'}</small>
      </div>
      <section className="dance-rule">
        <Waveform size={20} />
        <div>
          <strong>{props.style === 'rhythm' ? '四肢节奏分析' : props.style === 'chinese' ? '中国古典编制' : '现代温柔编制'}</strong>
          <span>{props.style === 'rhythm' ? '位置、速度与加速度信号量化驱动可配置打击音色' : props.style === 'chinese' ? '动作驱动太鼓 Pattern、古筝与萧' : '动作触发音频 2，并生成大提琴旋律'}</span>
        </div>
      </section>
      {props.style === 'rhythm' ? (
        <RhythmPercussionPanel
          settings={props.rhythmSettings}
          setSettings={props.setRhythmSettings}
          metrics={props.metrics}
        />
      ) : (
        <>
      <section className="dance-parameter-group">
        <div className="parameter-group-title"><span>动作轨迹</span><b>{props.settings.trailMaxPoints} 点</b></div>
        <div className="technique-toggles dance-visibility-toggles">
          <ToggleRow label="显示动作线条" value={props.settings.showTrailLines} onChange={(value) => props.setSettings((current) => ({ ...current, showTrailLines: value }))} />
          <ToggleRow label="显示动作圆点" value={props.settings.showTrailDots} onChange={(value) => props.setSettings((current) => ({ ...current, showTrailDots: value }))} />
        </div>
        <ParameterControl label="动作线条长度" value={props.settings.trailMaxPoints} min={8} max={180} step={1} unit="点" onChange={(value) => props.setSettings((current) => ({ ...current, trailMaxPoints: value }))} />
        <ParameterControl label="线条保留时间" value={props.settings.trailLifetimeMs} min={400} max={6000} step={100} unit="ms" onChange={(value) => props.setSettings((current) => ({ ...current, trailLifetimeMs: value }))} />
        <ParameterControl label="线条粗细" value={props.settings.trailLineWidth} min={0.5} max={10} step={0.1} onChange={(value) => props.setSettings((current) => ({ ...current, trailLineWidth: value }))} />
        <ParameterControl label="圆点大小" value={props.settings.trailDotSize} min={1} max={10} step={0.1} onChange={(value) => props.setSettings((current) => ({ ...current, trailDotSize: value }))} />
      </section>
      <section className="dance-parameter-group">
        <div className="parameter-group-title"><span>动作触发</span><b>实时生效</b></div>
        <ParameterControl label="动作触发阈值" value={props.settings.movementThreshold} min={1} max={40} step={0.5} onChange={(value) => props.setSettings((current) => ({ ...current, movementThreshold: value }))} />
        <ParameterControl label="最短音符触发间隔" value={props.settings.noteRestFrames} min={0} max={60} step={1} unit="帧" onChange={(value) => props.setSettings((current) => ({ ...current, noteRestFrames: value }))} />
        <ParameterControl label="动作采样长度" value={props.settings.movementBufferLength} min={12} max={180} step={1} unit="帧" onChange={(value) => props.setSettings((current) => ({ ...current, movementBufferLength: value }))} />
        <ParameterControl label="Pattern 静止保持" value={props.settings.patternRestFrames} min={0} max={180} step={1} unit="帧" onChange={(value) => props.setSettings((current) => ({ ...current, patternRestFrames: value }))} />
      </section>
      <section className="dance-parameter-group">
        <div className="parameter-group-title"><span>生成音乐</span><b>MIDI</b></div>
        <ParameterControl label="旋律力度" value={props.settings.melodyVelocity} min={1} max={127} step={1} onChange={(value) => props.setSettings((current) => ({ ...current, melodyVelocity: value }))} />
        <ParameterControl label="邻近音概率 λ" value={props.settings.noteLambda} min={0.01} max={0.5} step={0.01} onChange={(value) => props.setSettings((current) => ({ ...current, noteLambda: value }))} />
        <ParameterControl label="Pattern 播放速度" value={props.settings.patternSpeed} min={0.1} max={2} step={0.05} unit="×" onChange={(value) => props.setSettings((current) => ({ ...current, patternSpeed: value }))} />
        <ParameterControl label="Pattern 启动延迟" value={props.settings.patternStartDelayMs} min={0} max={5000} step={100} unit="ms" onChange={(value) => props.setSettings((current) => ({ ...current, patternStartDelayMs: value }))} />
      </section>
      <div className="metric-pair">
        <Metric {...props.metrics.primary} />
        <Metric {...props.metrics.secondary} />
      </div>
      <section className="dance-rule">
        <Cpu size={20} />
        <div><strong>指数概率选音</strong><span>五声音阶 · λ {props.settings.noteLambda} · 固定力度 {props.settings.melodyVelocity}</span></div>
      </section>
      <section className="score-guide">
        <div>
          <Waveform size={20} />
          <span><strong>同步伴奏</strong><small>{props.audioName}</small></span>
        </div>
        <div>
          <button onClick={props.openAudio}>选择</button>
          <button
            className={props.audioPlaying ? 'icon-action is-playing' : 'icon-action'}
            aria-label={props.audioPlaying ? '暂停同步伴奏' : '播放同步伴奏'}
            aria-pressed={props.audioPlaying}
            onClick={props.toggleAudio}
          >
            {props.audioPlaying ? <Pause size={16} weight="fill" /> : <Play size={16} weight="fill" />}
          </button>
        </div>
      </section>
        </>
      )}
    </>
  )
}

function RhythmPercussionSequencer({
  settings,
  setSettings,
  currentStep,
  sequencerHit,
  settingsLoaded,
  saving,
  onSave,
  onPreview,
}: {
  settings: RhythmPercussionSettings
  setSettings: Dispatch<SetStateAction<RhythmPercussionSettings>>
  currentStep: number
  sequencerHit?: EngineMetrics['sequencerHit']
  settingsLoaded: boolean
  saving: boolean
  onSave: () => Promise<void>
  onPreview: (pitch: number) => void
}) {
  const [view, setView] = useState<'steps' | 'probabilities'>('steps')
  const update = <Key extends keyof RhythmPercussionSettings>(key: Key, value: RhythmPercussionSettings[Key]) => {
    setSettings((current) => ({ ...current, [key]: value }))
  }
  const updateInstrument = (instrumentIndex: number, patch: Partial<RhythmInstrumentRule>) => {
    setSettings((current) => ({
      ...current,
      instruments: current.instruments.map((instrument, index) => index === instrumentIndex ? { ...instrument, ...patch } : instrument),
    }))
  }
  const cycleStep = (instrumentIndex: number, stepIndex: number) => {
    setSettings((current) => ({
      ...current,
      instruments: current.instruments.map((instrument, index) => {
        if (index !== instrumentIndex) return instrument
        const steps = [...instrument.steps]
        steps[stepIndex] = nextRhythmStepState(steps[stepIndex])
        return { ...instrument, steps }
      }),
    }))
  }
  return (
    <section className="rhythm-sequencer" aria-label="打击乐配置">
      <header className="rhythm-sequencer-header">
        <div><strong>打击乐配置</strong><span>{settings.instruments.length} SAMPLES · 8 BEATS · 32 STEPS</span></div>
        <div className="rhythm-sequencer-header-actions">
          <button className="rhythm-save-button" aria-pressed={view === 'probabilities'} onClick={() => setView(current => current === 'steps' ? 'probabilities' : 'steps')}>
            <Waveform size={15} />{view === 'steps' ? '查看概率分布' : '返回步进编辑'}
          </button>
          <button className="rhythm-save-button" disabled={!settingsLoaded || saving} onClick={() => void onSave()}>
            <FloppyDisk size={15} />
            {saving ? '正在保存' : settingsLoaded ? '保存全部参数' : '正在加载'}
          </button>
          <div className="rhythm-matrix-legend" aria-label="卡拍状态图例">
            <span className="state-c"><i aria-hidden="true" /><small>禁止</small></span>
            <span className="state-b"><i aria-hidden="true" /><small>允许</small></span>
            <span className="state-a"><i aria-hidden="true" /><small>推荐</small></span>
          </div>
        </div>
      </header>
      <div className="rhythm-playhead" aria-live="polite" aria-label={currentStep >= 0 ? `音序器当前行进到第 ${currentStep + 1} Step` : '音序器等待启动'}>
        <div className="rhythm-playhead-readout">
          <span>音序器行进</span>
          <b>{currentStep >= 0 ? `${String(currentStep + 1).padStart(2, '0')} / ${RHYTHM_STEP_COUNT}` : `-- / ${RHYTHM_STEP_COUNT}`}</b>
        </div>
        <div className="rhythm-playhead-track" aria-hidden="true">
          {Array.from({ length: RHYTHM_STEP_COUNT }, (_, step) => (
            <i key={step} className={`${step === currentStep ? 'is-current ' : ''}${step % 4 === 0 ? 'is-downbeat' : ''}`} />
          ))}
        </div>
      </div>
      <div className="rhythm-sequencer-settings">
        <ParameterControl label="BPM" value={settings.bpm} min={40} max={240} step={1} onChange={(value) => update('bpm', value)} />
        <ParameterControl label="Step 上限" value={settings.maxQueuedHits} min={1} max={16} step={1} unit="个" onChange={(value) => update('maxQueuedHits', value)} />
        <ParameterControl
          label="死区"
          description="距下一 Step 小于该值时才接收动作；0 表示不接收，1 表示整步均可接收。"
          value={settings.deadZoneSteps}
          min={0}
          max={1}
          step={0.05}
          unit="step"
          onChange={(value) => update('deadZoneSteps', value)}
        />
        <ParameterControl label="A / B 倍率" value={settings.aProbabilityMultiplier} min={1} max={5} step={0.1} unit="×" onChange={(value) => update('aProbabilityMultiplier', value)} />
      </div>
      {view === 'probabilities' ? <RhythmProbabilityHistograms settings={settings} currentStep={currentStep} /> : <div className="rhythm-sequencer-scroll" tabIndex={0}>
        <div className="rhythm-step-ruler" aria-hidden="true">
          {Array.from({ length: RHYTHM_STEP_COUNT }, (_, step) => <span key={step} className={step % 4 === 0 ? 'is-downbeat' : step % 4 === 2 ? 'is-offbeat' : ''}>{rhythmBeatMarker(step)}</span>)}
        </div>
        <div className="rhythm-tracks">
          {settings.instruments.map((instrument, instrumentIndex) => (
            <article className="rhythm-track" key={instrument.id}>
              <header className="rhythm-track-header">
                <label className="sample-track-select"><span>P{instrument.pitch}</span><select aria-label={'轨道 ' + (instrumentIndex + 1) + ' 采样'} value={instrument.pitch} title={drumSampleForPitch(instrument.pitch)?.fileName} onChange={(event) => {
                  const sample = drumSampleForPitch(Number(event.target.value))!
                  updateInstrument(instrumentIndex, { pitch: sample.pitch, name: sample.name })
                }}>{DRUM_SAMPLES.map(sample => <option key={sample.pitch} value={sample.pitch}>{sample.pitch} · {sample.name}</option>)}</select></label>
                <button className="sample-preview" aria-label={'试听 ' + instrument.name} title={drumSampleForPitch(instrument.pitch)?.fileName} onClick={() => onPreview(instrument.pitch)}><Play size={13} weight="fill" />试听</button>
                <label className="rhythm-track-factor">概率因子 <input aria-label={`${instrument.name} 概率因子`} type="range" min={0} max={10} step={0.1} value={instrument.probabilityFactor} onChange={(event) => updateInstrument(instrumentIndex, { probabilityFactor: Number(event.target.value) })} /><output>{instrument.probabilityFactor.toFixed(1)}</output></label>
              </header>
              <div className="rhythm-track-steps" aria-label={`${instrument.name} 的 32 Step 卡拍位置`}>
                {instrument.steps.map((state, stepIndex) => (
                  <button
                    key={stepIndex}
                    className={`rhythm-step-cell state-${state.toLowerCase()} ${stepIndex % 4 === 0 ? 'is-downbeat' : stepIndex % 4 === 2 ? 'is-offbeat' : ''} ${sequencerHit?.step === stepIndex && sequencerHit.instrumentIds.includes(instrument.id) ? 'is-triggered' : ''}`}
                    aria-label={`${instrument.name} 第 ${stepIndex + 1} Step：${rhythmStateLabel(state)}${sequencerHit?.step === stepIndex && sequencerHit.instrumentIds.includes(instrument.id) ? '，刚刚奏响' : ''}，点击切换`}
                    onClick={() => cycleStep(instrumentIndex, stepIndex)}
                  />
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>
      }
    </section>
  )
}

function RhythmPercussionPanel({ settings, setSettings, metrics }: {
  settings: RhythmPercussionSettings
  setSettings: Dispatch<SetStateAction<RhythmPercussionSettings>>
  metrics: EngineMetrics
}) {
  const update = <Key extends keyof RhythmPercussionSettings>(key: Key, value: RhythmPercussionSettings[Key]) => {
    setSettings((current) => ({ ...current, [key]: value }))
  }
  const detectionMode = settings.thresholdEnabled ? 'threshold' : 'peak'
  const updateDetectionMode = (mode: 'peak' | 'threshold') => {
    setSettings((current) => ({ ...current, peakEnabled: mode === 'peak', thresholdEnabled: mode === 'threshold' }))
  }
  return (
    <>
      <section className="dance-parameter-group rhythm-limb-group">
        <div className="parameter-group-title"><span>四肢曲线</span><b>点击显隐</b></div>
        <div className="rhythm-limb-toggles">
          {RHYTHM_LIMBS.map((limb) => (
            <button key={limb.id} className={settings.visibleLimbs[limb.id] ? 'rhythm-limb-toggle is-active' : 'rhythm-limb-toggle'} style={{ '--limb-color': limb.color } as React.CSSProperties} aria-pressed={settings.visibleLimbs[limb.id]} onClick={() => update('visibleLimbs', { ...settings.visibleLimbs, [limb.id]: !settings.visibleLimbs[limb.id] })}>
              <i /><span>{limb.label}</span><small>{limb.shortLabel}</small>
            </button>
          ))}
        </div>
        <ParameterControl label="曲线时间窗口" value={settings.historyMs} min={1500} max={12000} step={250} unit="ms" onChange={(value) => update('historyMs', value)} />
      </section>
      <section className="dance-parameter-group">
        <div className="parameter-group-title"><span>检测模式</span><b>二选一</b></div>
        <SegmentedControl
          options={[["峰值检测", "peak"], ["阈值检测", "threshold"]]}
          value={detectionMode}
          onChange={updateDetectionMode}
        />
      </section>

      <section className="dance-parameter-group rhythm-detection-group">
        <div className="parameter-group-title"><span>实时峰值检测</span><b>{settings.peakEnabled ? 'ON' : 'OFF'}</b></div>
        <div className="control-caption"><span>检测对象</span><b>{signalLabel(settings.peakTarget)}</b></div>
        <SegmentedControl options={SIGNAL_OPTIONS} value={settings.peakTarget} onChange={(value) => update('peakTarget', value)} />
        <ParameterControl label="最小峰高" value={settings.peakMinHeight} min={0.02} max={1} step={0.01} onChange={(value) => update('peakMinHeight', value)} />
        <ParameterControl label="峰值突出度" value={settings.peakProminence} min={0.01} max={0.8} step={0.01} onChange={(value) => update('peakProminence', value)} />
        <ParameterControl label="检测窗口" value={settings.peakWindowSamples} min={3} max={31} step={2} unit="帧" onChange={(value) => update('peakWindowSamples', value)} />
        <ParameterControl label="峰值最短间隔" value={settings.peakDistanceMs} min={60} max={2000} step={20} unit="ms" onChange={(value) => update('peakDistanceMs', value)} />
      </section>

      <section className="dance-parameter-group rhythm-detection-group">
        <div className="parameter-group-title"><span>实时阈值检测</span><b>{settings.thresholdEnabled ? 'ON' : 'OFF'}</b></div>
        <div className="control-caption"><span>检测对象</span><b>{signalLabel(settings.thresholdTarget)}</b></div>
        <SegmentedControl options={SIGNAL_OPTIONS} value={settings.thresholdTarget} onChange={(value) => update('thresholdTarget', value)} />
        <div className="control-caption"><span>越界方向</span><b>{settings.thresholdDirection === 'above' ? '高于阈值' : '低于阈值'}</b></div>
        <SegmentedControl options={[["高于", "above"], ["低于", "below"]]} value={settings.thresholdDirection} onChange={(value) => update('thresholdDirection', value)} />
        <ParameterControl label="阈值" value={settings.thresholdValue} min={0.01} max={0.99} step={0.01} onChange={(value) => update('thresholdValue', value)} />
        <ParameterControl label="回差" value={settings.thresholdHysteresis} min={0} max={0.4} step={0.01} onChange={(value) => update('thresholdHysteresis', value)} />
        <ParameterControl label="触发冷却" value={settings.thresholdCooldownMs} min={60} max={2000} step={20} unit="ms" onChange={(value) => update('thresholdCooldownMs', value)} />
      </section>

      <section className="dance-parameter-group">
        <div className="parameter-group-title"><span>信号标定与力度</span><b>0.00 - 1.00</b></div>
        <ParameterControl label="平滑采样数" value={settings.smoothingSamples} min={1} max={12} step={1} unit="帧" onChange={(value) => update('smoothingSamples', value)} />
        <ParameterControl label="速度满量程" value={settings.speedFullScale} min={0.4} max={8} step={0.1} unit="/s" onChange={(value) => update('speedFullScale', value)} />
        <ParameterControl label="加速度满量程" value={settings.accelerationFullScale} min={2} max={80} step={1} unit="/s²" onChange={(value) => update('accelerationFullScale', value)} />
        <ParameterControl label="最小 MIDI 力度" value={settings.velocityMin} min={1} max={126} step={1} onChange={(value) => update('velocityMin', Math.min(value, settings.velocityMax))} />
        <ParameterControl label="最大 MIDI 力度" value={settings.velocityMax} min={2} max={127} step={1} onChange={(value) => update('velocityMax', Math.max(value, settings.velocityMin))} />
      </section>
      <div className="metric-pair">
        <Metric {...metrics.primary} />
        <Metric {...metrics.secondary} />
      </div>
    </>
  )
}

const SIGNAL_OPTIONS: Array<[string, RhythmPercussionSettings['peakTarget']]> = [
  ['位置', 'position'],
  ['速度', 'speed'],
  ['加速度', 'acceleration'],
]

function signalLabel(target: RhythmPercussionSettings['peakTarget']) {
  return target === 'position' ? '位置' : target === 'speed' ? '速度模量' : '加速度模量'
}

function nextRhythmStepState(state: RhythmStepState): RhythmStepState {
  return state === 'C' ? 'B' : state === 'B' ? 'A' : 'C'
}

function rhythmStateLabel(state: RhythmStepState) {
  return state === 'A' ? '推荐' : state === 'B' ? '允许' : '禁止'
}

function rhythmBeatMarker(step: number) {
  if (step % 2 !== 0) return ''
  const beat = Math.floor(step / 4) + 1
  return step % 4 === 0 ? String(beat) : `${beat}&`
}

function clampNumber(value: number, min: number, max: number, fallback: number) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : fallback
}

const PIANO_ROLL_BEATS = 8

function formatRecordingTime(durationMs: number) {
  const minutes = Math.floor(durationMs / 60_000)
  const seconds = (durationMs % 60_000) / 1000
  return `${String(minutes).padStart(2, '0')}:${seconds.toFixed(1).padStart(4, '0')}`
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="metric"><span>{label}</span><strong>{value}</strong></div>
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <button className="toggle-row" role="switch" aria-checked={value} onClick={() => onChange(!value)}>
      <span>{label}</span>
      <i className={value ? 'is-active' : ''}><b /></i>
    </button>
  )
}

function ParameterControl({ label, description, value, min, max, step, unit, onChange }: {
  label: string
  description?: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  onChange: (value: number) => void
}) {
  const update = (rawValue: string) => {
    const parsed = Number(rawValue)
    if (Number.isFinite(parsed)) onChange(Math.min(max, Math.max(min, parsed)))
  }
  return (
    <label className="parameter-control">
      <span title={description}>{label}{description && <small className="parameter-help">{description}</small>}</span>
      <div className="parameter-value">
        <input type="number" value={value} min={min} max={max} step={step} onChange={(event) => update(event.target.value)} />
        {unit && <small>{unit}</small>}
      </div>
      <input type="range" value={value} min={min} max={max} step={step} onChange={(event) => update(event.target.value)} />
    </label>
  )
}

function SegmentedControl<T extends string | boolean>({
  options,
  value,
  onChange,
}: {
  options: Array<[string, T]>
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="segmented-control">
      {options.map(([label, option]) => (
        <button key={label} className={value === option ? 'is-active' : ''} aria-pressed={value === option} onClick={() => onChange(option)}>{label}</button>
      ))}
    </div>
  )
}
function MidiPianoRoll({ snapshot, recording, danceStyle, bpm }: { snapshot: MidiRecordingSnapshot; recording: boolean; danceStyle: DanceStyle; bpm: number }) {
  const cursorRef = useRef<SVGLineElement>(null)
  const cursorTimingRef = useRef({ elapsedMs: snapshot.elapsedMs, measuredAt: snapshot.capturedAt })
  const keyboardWidth = 54
  const width = 1000
  const height = 146
  const headerHeight = 24
  const plotWidth = width - keyboardWidth
  const plotHeight = height - headerHeight
  const safeBpm = Math.min(240, Math.max(40, bpm || 60))
  const beatDurationMs = 60_000 / safeBpm
  const windowDurationMs = beatDurationMs * PIANO_ROLL_BEATS
  const segmentIndex = Math.floor(snapshot.elapsedMs / windowDurationMs)
  const viewStart = segmentIndex * windowDurationMs
  const viewEnd = viewStart + windowDurationMs
  const danceVoices = DANCE_VOICE_RANGES[danceStyle]
  const minNote = Math.min(...danceVoices.map((voice) => voice.min))
  const maxNote = Math.max(...danceVoices.map((voice) => voice.max))
  const noteHeight = plotHeight / (maxNote - minNote + 1)
  const timeToX = (timeMs: number) => keyboardWidth + ((timeMs - viewStart) / windowDurationMs) * plotWidth
  const beats = Array.from({ length: PIANO_ROLL_BEATS + 1 }, (_, index) => ({
    number: segmentIndex * PIANO_ROLL_BEATS + index + 1,
    timeMs: viewStart + index * beatDurationMs,
  }))
  const visibleNotes = snapshot.notes.filter((note) => (
    note.note >= minNote
    && note.note <= maxNote
    && note.startMs + note.durationMs >= viewStart
    && note.startMs <= viewEnd
  ))
  const cursorX = timeToX(snapshot.elapsedMs)
  const instrumentLabel = danceStyle === 'chinese' ? '中国古典舞蹈' : danceStyle === 'modern' ? '现代温柔舞蹈' : '节奏鼓点'
  const rangeLabel = danceVoices.map((voice) => voice.label + ' ' + midiNoteName(voice.min) + '–' + midiNoteName(voice.max)).join(' · ')
  useEffect(() => {
    cursorTimingRef.current = { elapsedMs: snapshot.elapsedMs, measuredAt: snapshot.capturedAt }
  }, [snapshot.capturedAt, snapshot.elapsedMs])

  useEffect(() => {
    const cursor = cursorRef.current
    if (!cursor) return

    let animationFrame = 0
    const updateCursor = (now: number) => {
      const timing = cursorTimingRef.current
      const elapsedMs = timing.elapsedMs + now - timing.measuredAt
      const progress = Math.min(1, Math.max(0, (elapsedMs - viewStart) / windowDurationMs))
      const calculatedX = keyboardWidth + progress * plotWidth
      const renderedX = Number(cursor.getAttribute('x1'))
      const x = Math.max(Number.isFinite(renderedX) ? renderedX : keyboardWidth, calculatedX)
      cursor.setAttribute('x1', String(x))
      cursor.setAttribute('x2', String(x))
      animationFrame = requestAnimationFrame(updateCursor)
    }
    animationFrame = requestAnimationFrame(updateCursor)
    return () => cancelAnimationFrame(animationFrame)
  }, [cursorX, keyboardWidth, plotWidth, viewStart, windowDurationMs])

  return (
    <section className="piano-roll-window" aria-label="MIDI 钢琴卷帘">
      <div className="piano-roll-header">
        <span><i className={recording ? 'is-recording' : 'is-live'} /> MIDI 钢琴卷帘</span>
        <strong>{rangeLabel} · {`8 拍 · ${safeBpm} BPM · ${snapshot.notes.length} NOTES`}</strong>
      </div>
      <svg className="piano-roll" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={`${instrumentLabel} ${midiNoteName(minNote)} 到 ${midiNoteName(maxNote)} 的八拍 MIDI 钢琴卷帘`}>
        <rect width={width} height={height} fill="rgba(9,11,10,.12)" />
        {Array.from({ length: maxNote - minNote + 1 }, (_, index) => {
          const note = maxNote - index
          const y = headerHeight + index * noteHeight
          const black = [1, 3, 6, 8, 10].includes(note % 12)
          return (
            <g key={note}>
              <rect x={0} y={y} width={keyboardWidth} height={noteHeight} fill={black ? 'rgba(23,27,24,.36)' : 'rgba(216,222,217,.46)'} stroke="rgba(8,10,9,.4)" strokeWidth=".35" />
              <line x1={keyboardWidth} x2={width} y1={y} y2={y} stroke={note % 12 === 0 ? 'rgba(238,245,239,.16)' : 'rgba(238,245,239,.045)'} strokeWidth={note % 12 === 0 ? 1 : .5} />
              {note % 12 === 0 && <text x={keyboardWidth - 5} y={y + noteHeight * .82} textAnchor="end" fill={black ? '#eef5ef' : '#172000'} fontSize="7">C{Math.floor(note / 12) - 1}</text>}
            </g>
          )
        })}
        {beats.map((beat) => {
          const x = timeToX(beat.timeMs)
          return (
            <g key={beat.timeMs}>
              <line x1={x} x2={x} y1={headerHeight} y2={height} stroke="rgba(238,245,239,.13)" strokeWidth="1" />
              <text x={x + 5} y={15} fill="#8b958e" fontSize="9">{beat.number}</text>
            </g>
          )
        })}
        {visibleNotes.map((note, index) => {
          const x = Math.max(keyboardWidth, timeToX(note.startMs))
          const noteEnd = Math.min(width, timeToX(note.startMs + note.durationMs))
          const y = headerHeight + (maxNote - note.note) * noteHeight
          const voiceColor = danceVoices.find((voice) => voice.channel === note.channel)?.color
          return <rect key={`${note.channel}-${note.note}-${note.startMs}-${index}`} x={x} y={y + .25} width={Math.max(2, noteEnd - x)} height={Math.max(1.1, noteHeight - .5)} rx="1" fill={note.active ? '#eef5ef' : voiceColor ?? '#b8ff27'} opacity={.58 + note.velocity / 127 * .42} />
        })}
          <line
            ref={cursorRef}
            className={recording ? 'piano-roll-cursor recording-cursor' : 'piano-roll-cursor live-cursor'}
            x1={cursorX}
            x2={cursorX}
            y1={headerHeight}
            y2={height}
            stroke={recording ? '#f05d69' : '#b8ff27'}
            strokeWidth="2"
          />
      </svg>
    </section>
  )
}
