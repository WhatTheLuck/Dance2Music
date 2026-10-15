import { ArrowsIn, ArrowsOut } from '@phosphor-icons/react'
import { useEffect, useRef } from 'react'
import { CAMERA_RESOLUTION_PRESETS, type CameraResolution } from '../config/camera'
import type { DanceSettings } from '../config/dance'
import type { RhythmPercussionSettings } from '../config/rhythmPercussion'
import { DanceEngine } from '../engines/DanceEngine'
import { RhythmPercussionEngine } from '../engines/RhythmPercussionEngine'
import type { EngineContext } from '../engines/types'
import type { MidiService } from '../services/midi/MidiService'
import { INFERENCE_QUALITY_PRESETS, MediaPipeTracker, type InferenceQuality, type TrackerState } from '../services/tracking/MediaPipeTracker'
import type { DanceStyle, EngineMetrics, PerformancePulse, VideoSource } from '../types/performance'
import { ThreePulseField, type ThreePulseFieldHandle } from '../visual/ThreePulseField'
import { TrackingOverlayRenderer } from '../visual/TrackingOverlayRenderer'
export interface RuntimeStatus {
  tracker: TrackerState
  delegate: 'GPU' | 'CPU'
  renderFps: number
  inferenceFps: number
  inferenceMs: number
  inferenceWidth: number
  inferenceHeight: number
  videoWidth: number
  videoHeight: number
  hands: number
  pose: boolean
  sourceError: string | null
  cameraDevices: CameraDeviceInfo[]
  activeCameraId: string | null
}
export interface CameraDeviceInfo {
  deviceId: string
  label: string
}
interface PerformanceStageProps {
  danceStyle: DanceStyle
  danceSettings: DanceSettings
  rhythmSettings: RhythmPercussionSettings
  source: VideoSource
  cameraId: string
  cameraResolution: CameraResolution
  testVideoUrl: string
  inferenceQuality: InferenceQuality
  midi: MidiService
  danceAudio: NonNullable<EngineContext['danceAudio']>
  onMetrics: (metrics: EngineMetrics) => void
  onRuntime: (status: RuntimeStatus) => void
  onPulse: (pulse: Omit<PerformancePulse, 'id' | 'createdAt'>) => void
}
export function PerformanceStage({ danceStyle, danceSettings, rhythmSettings, source, cameraId, cameraResolution, testVideoUrl, inferenceQuality, midi, danceAudio, onMetrics, onRuntime, onPulse }: PerformanceStageProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const particlesRef = useRef<ThreePulseFieldHandle>(null)
  const trackerRef = useRef<MediaPipeTracker | null>(null)
  const overlayRendererRef = useRef(new TrackingOverlayRenderer())
  const enginesRef = useRef({ dance: new DanceEngine(), rhythm: new RhythmPercussionEngine() })
  const propsRef = useRef({ danceStyle, danceSettings, rhythmSettings, source, inferenceQuality, danceAudio })
  const callbacksRef = useRef({ onMetrics, onRuntime, onPulse })
  const sourceErrorRef = useRef<string | null>(null)
  const cameraDevicesRef = useRef<CameraDeviceInfo[]>([])
  const activeCameraIdRef = useRef<string | null>(null)
  const engineContextRef = useRef<EngineContext | null>(null)

  useEffect(() => {
    propsRef.current = { danceStyle, danceSettings, rhythmSettings, source, inferenceQuality, danceAudio }
  }, [danceStyle, danceSettings, rhythmSettings, source, inferenceQuality, danceAudio])

  useEffect(() => {
    callbacksRef.current = { onMetrics, onRuntime, onPulse }
  }, [onMetrics, onRuntime, onPulse])

  useEffect(() => {
    const mediaDevices = navigator.mediaDevices
    if (!mediaDevices?.enumerateDevices) return
    let cancelled = false

    const refreshCameraDevices = async () => {
      try {
        const devices = await mediaDevices.enumerateDevices()
        if (cancelled) return
        cameraDevicesRef.current = devices
          .filter((device) => device.kind === 'videoinput')
          .map((device, index) => ({
            deviceId: device.deviceId,
            label: device.label || `摄像头 ${index + 1}`,
          }))
      } catch {
        if (!cancelled) cameraDevicesRef.current = []
      }
    }

    void refreshCameraDevices()
    mediaDevices.addEventListener?.('devicechange', refreshCameraDevices)
    return () => {
      cancelled = true
      mediaDevices.removeEventListener?.('devicechange', refreshCameraDevices)
    }
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let stream: MediaStream | null = null
    let cancelled = false

    const start = async () => {
      sourceErrorRef.current = null
      video.pause()
      video.srcObject = null
      video.removeAttribute('src')
      video.load()
      activeCameraIdRef.current = null
      if (source === 'demo') {
        video.src = testVideoUrl
        video.loop = true
        video.muted = true
        try {
          await video.play()
        } catch {
          sourceErrorRef.current = '测试视频无法播放，请切换其他视频。'
        }
        return
      }
      const mediaDevices = navigator.mediaDevices
      if (!mediaDevices?.getUserMedia) {
        sourceErrorRef.current = getCameraCapabilityError()
        callbacksRef.current.onRuntime({
          tracker: trackerRef.current?.state ?? 'idle',
          delegate: trackerRef.current?.delegate ?? 'GPU',
          renderFps: 0,
          inferenceFps: 0,
          inferenceMs: 0,
          inferenceWidth: INFERENCE_QUALITY_PRESETS[propsRef.current.inferenceQuality].width,
          inferenceHeight: INFERENCE_QUALITY_PRESETS[propsRef.current.inferenceQuality].height,
          videoWidth: 0,
          videoHeight: 0,
          hands: 0,
          pose: false,
          sourceError: sourceErrorRef.current,
          cameraDevices: cameraDevicesRef.current,
          activeCameraId: null,
        })
        return
      }
      try {
        const resolution = CAMERA_RESOLUTION_PRESETS[cameraResolution]
        stream = await mediaDevices.getUserMedia({
          video: {
            width: { ideal: resolution.width, max: resolution.width },
            height: { ideal: resolution.height, max: resolution.height },
            frameRate: { ideal: 30, max: 30 },
            ...(cameraId ? { deviceId: { exact: cameraId } } : { facingMode: 'user' }),
          },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        video.srcObject = stream
        video.muted = true
        await video.play()
        activeCameraIdRef.current = stream.getVideoTracks()[0]?.getSettings().deviceId ?? cameraId ?? null
        try {
          const devices = await mediaDevices.enumerateDevices()
          cameraDevicesRef.current = devices
            .filter((device) => device.kind === 'videoinput')
            .map((device, index) => ({
              deviceId: device.deviceId,
              label: device.label || `摄像头 ${index + 1}`,
            }))
        } catch {
          // The active stream remains usable even if device enumeration is blocked.
        }
        sourceErrorRef.current = null
      } catch (error) {
        sourceErrorRef.current = getCameraErrorMessage(error)
        callbacksRef.current.onRuntime({
          tracker: trackerRef.current?.state ?? 'idle',
          delegate: trackerRef.current?.delegate ?? 'GPU',
          renderFps: 0,
          inferenceFps: 0,
          inferenceMs: 0,
          inferenceWidth: INFERENCE_QUALITY_PRESETS[propsRef.current.inferenceQuality].width,
          inferenceHeight: INFERENCE_QUALITY_PRESETS[propsRef.current.inferenceQuality].height,
          videoWidth: 0,
          videoHeight: 0,
          hands: 0,
          pose: false,
          sourceError: sourceErrorRef.current,
          cameraDevices: cameraDevicesRef.current,
          activeCameraId: null,
        })
      }
    }
    void start()
    return () => {
      cancelled = true
      stream?.getTracks().forEach((track) => track.stop())
      video.pause()
      video.srcObject = null
    }
  }, [cameraId, cameraResolution, source, testVideoUrl])

  useEffect(() => {
    const video = videoRef.current
    const canvas = overlayRef.current
    if (!video || !canvas) return
    const tracker = new MediaPipeTracker()
    const danceEngine = enginesRef.current.dance
    const rhythmEngine = enginesRef.current.rhythm
    trackerRef.current = tracker
    let animationFrame = 0
    let disposed = false
    let frames = 0
    let fpsWindowStart = performance.now()
    let renderFps = 0
    let lastUiUpdate = 0
    let lastTrackingTimestamp = -1
    let lastOverlayDrawAt = 0
    let latestMetrics: EngineMetrics = {
      primary: { label: '等待识别', value: '待机' },
      secondary: { label: '动作', value: '待机' },
      gesture: '进入画面，开始演奏',
    }

    const context: EngineContext = {
      midi,
      danceAudio: {
        hasSource: () => propsRef.current.danceAudio.hasSource(),
        play: () => propsRef.current.danceAudio.play(),
        pause: () => propsRef.current.danceAudio.pause(),
      },
      emitPulse: (pulse) => {
        particlesRef.current?.burst(pulse)
        callbacksRef.current.onPulse(pulse)
      },
    }
    engineContextRef.current = context
    enginesRef.current.dance.initialize()

    const initialize = async () => {
      try {
        await tracker.initialize()
      } catch {
        // Error state is sent through the runtime status below.
      }
      if (!disposed) animationFrame = requestAnimationFrame(loop)
    }

    const loop = (now: number) => {
      const current = propsRef.current
      tracker.setInferenceQuality(current.inferenceQuality)
      const frame = tracker.process(video, now)
      const engine = current.danceStyle === 'rhythm' ? enginesRef.current.rhythm : enginesRef.current.dance
      if (current.danceStyle !== 'rhythm') enginesRef.current.dance.style = current.danceStyle
      enginesRef.current.dance.settings = current.danceSettings
      enginesRef.current.rhythm.settings = current.rhythmSettings
      const hasNewTrackingFrame = frame.timestamp !== lastTrackingTimestamp
      if (hasNewTrackingFrame) {
        latestMetrics = engine.process(frame, context)
        lastTrackingTimestamp = frame.timestamp
      }

      if (hasNewTrackingFrame || now - lastOverlayDrawAt >= TARGET_OVERLAY_INTERVAL_MS) {
        overlayRendererRef.current.draw({
          canvas,
          video,
          videoFit: current.source === 'demo' ? 'contain' : 'cover',
          frame,
          danceStyle: current.danceStyle,
          rhythm: enginesRef.current.rhythm.visualState,
          rhythmSettings: current.rhythmSettings,
          danceSettings: current.danceSettings,
        })
        lastOverlayDrawAt = now
      }

      frames += 1
      if (now - fpsWindowStart >= 1000) {
        renderFps = (frames * 1000) / (now - fpsWindowStart)
        frames = 0
        fpsWindowStart = now
      }
      if (now - lastUiUpdate > 160) {
        callbacksRef.current.onMetrics(latestMetrics)
        callbacksRef.current.onRuntime({
          tracker: tracker.state,
          delegate: tracker.delegate,
          renderFps,
          inferenceFps: frame.inferenceFps,
          inferenceMs: frame.inferenceMs,
          inferenceWidth: tracker.inferenceWidth,
          inferenceHeight: tracker.inferenceHeight,
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
          hands: frame.hands.length,
          pose: Boolean(frame.pose),
          sourceError: sourceErrorRef.current ?? tracker.error,
          cameraDevices: cameraDevicesRef.current,
          activeCameraId: activeCameraIdRef.current,
        })
        lastUiUpdate = now
      }
      animationFrame = requestAnimationFrame(loop)
    }

    void initialize()
    return () => {
      disposed = true
      cancelAnimationFrame(animationFrame)
      tracker.close()
      danceEngine.reset(context)
      rhythmEngine.reset()
      midi.allNotesOff()
      if (engineContextRef.current === context) engineContextRef.current = null
    }
  }, [midi])

  useEffect(() => {
    const context = engineContextRef.current ?? { midi, emitPulse: () => undefined }
    midi.allNotesOff()
    if (danceStyle === 'rhythm') {
      enginesRef.current.dance.reset(context)
      enginesRef.current.rhythm.activate(context)
    } else {
      enginesRef.current.rhythm.reset()
      enginesRef.current.dance.style = danceStyle
      enginesRef.current.dance.activate(context)
    }
  }, [danceStyle, midi])

  const toggleFullscreen = () => {
    const stage = stageRef.current
    if (!stage) return
    if (document.fullscreenElement === stage) {
      void document.exitFullscreen().catch(() => undefined)
      return
    }
    void stage.requestFullscreen().catch(() => undefined)
  }

  return (
    <div className="performance-stage" ref={stageRef}>
      <video
        ref={videoRef}
        className={source === 'demo' ? 'camera-feed is-contained' : 'camera-feed'}
        playsInline
        aria-label={source === 'camera' ? '实时摄像头画面' : '测试视频画面'}
      />
      <div className="camera-grade" aria-hidden="true" />
      <ThreePulseField ref={particlesRef} />
      <canvas ref={overlayRef} className="tracking-overlay" aria-hidden="true" />
      <div className="stage-corners" aria-hidden="true">
        <span /><span /><span /><span />
      </div>
      <button className="stage-fullscreen-hint" type="button" aria-label="切换全屏" title="切换全屏" onClick={toggleFullscreen}>
        <ArrowsOut className="enter-fullscreen-icon" size={17} />
        <ArrowsIn className="exit-fullscreen-icon" size={17} />
      </button>
    </div>
  )
}

const TARGET_OVERLAY_INTERVAL_MS = 1000 / 30

function getCameraCapabilityError() {
  if (!window.isSecureContext) {
    return '摄像头需要安全连接。请使用桌面版 Chrome 或 Edge 打开 http://localhost 地址，或通过 HTTPS 访问。'
  }
  return '当前浏览器无法访问摄像头。请使用桌面版 Chrome 或 Edge，并确认摄像头权限已开启。'
}

function getCameraErrorMessage(error: unknown) {
  if (!(error instanceof DOMException)) return error instanceof Error ? error.message : '摄像头启动失败。'
  if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
    return '摄像头权限被拒绝。请在地址栏的网站权限中允许摄像头，然后重新选择“实时摄像头”。'
  }
  if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
    return '未找到可用摄像头，或所选设备已断开。请连接摄像头后重试。'
  }
  if (error.name === 'NotReadableError' || error.name === 'AbortError') {
    return '摄像头正被其他程序占用。请关闭占用摄像头的应用后重试。'
  }
  return `摄像头启动失败：${error.message || error.name}`
}
