import {
  FilesetResolver,
  PoseLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision'
import type { TrackingFrame } from '../../types/performance'

export const INFERENCE_QUALITY_PRESETS = {
  low: { width: 256, height: 144, label: '流畅' },
  balanced: { width: 384, height: 216, label: '均衡' },
  high: { width: 512, height: 288, label: '清晰' },
} as const
export type InferenceQuality = keyof typeof INFERENCE_QUALITY_PRESETS

const DEFAULT_INFERENCE_QUALITY: InferenceQuality = 'low'
export const DEFAULT_TARGET_INTERVAL_MS = 1000 / 30
const POSE_SMOOTHING_MIN_ALPHA = 0.28
const POSE_SMOOTHING_MAX_ALPHA = 0.68
const POSE_FAST_MOTION_DISTANCE = 0.055
const POSE_HOLD_FRAMES = 3
export type TrackerState = 'idle' | 'loading' | 'ready' | 'error'

export class MediaPipeTracker {
  readonly canvas = document.createElement('canvas')
  state: TrackerState = 'idle'
  delegate: 'GPU' | 'CPU' = 'GPU'
  error: string | null = null
  inferenceQuality: InferenceQuality = DEFAULT_INFERENCE_QUALITY

  private poseLandmarker: PoseLandmarker | null = null
  private lastInferenceAt = 0
  private lastVideoTime = -1
  private lastFpsAt = 0
  private inferenceFrames = 0
  private inferenceFps = 0
  private previousPose: NormalizedLandmark[] | null = null
  private missingPoseFrames = 0
  private latest: TrackingFrame = {
    timestamp: 0,
    hands: [],
    handsDetected: false,
    pose: null,
    inferenceFps: 0,
    inferenceMs: 0,
  }

  constructor() {
    const preset = INFERENCE_QUALITY_PRESETS[this.inferenceQuality]
    this.canvas.width = preset.width
    this.canvas.height = preset.height
  }

  get inferenceWidth() {
    return this.canvas.width
  }

  get inferenceHeight() {
    return this.canvas.height
  }

  async initialize() {
    if (this.state === 'ready' || this.state === 'loading') return
    this.state = 'loading'
    try {
      await this.createLandmarkers('GPU')
      this.delegate = 'GPU'
      this.state = 'ready'
    } catch (gpuError) {
      console.warn('MediaPipe GPU delegate unavailable, falling back to CPU.', gpuError)
      try {
        await this.createLandmarkers('CPU')
        this.delegate = 'CPU'
        this.state = 'ready'
      } catch (cpuError) {
        this.state = 'error'
        this.error = cpuError instanceof Error ? cpuError.message : 'MediaPipe 初始化失败。'
        throw cpuError
      }
    }
  }

  process(video: HTMLVideoElement, now = performance.now()) {
    if (this.state !== 'ready' || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return this.latest
    if (now - this.lastInferenceAt < DEFAULT_TARGET_INTERVAL_MS) return this.latest
    if (video.currentTime === this.lastVideoTime) return this.latest

    const context = this.canvas.getContext('2d', { alpha: false })
    if (!context) return this.latest

    context.save()
    context.translate(this.inferenceWidth, 0)
    context.scale(-1, 1)
    context.drawImage(video, 0, 0, this.inferenceWidth, this.inferenceHeight)
    context.restore()
    this.lastVideoTime = video.currentTime

    const startedAt = performance.now()
    let pose: NormalizedLandmark[] | null = null

    if (this.poseLandmarker) {
      this.poseLandmarker.detectForVideo(this.canvas, now, (result) => {
        const detectedPose = result.landmarks[0]
        if (detectedPose) {
          pose = smoothLandmarks(detectedPose, this.previousPose)
          this.previousPose = cloneLandmarks(pose)
          this.missingPoseFrames = 0
        } else if (this.previousPose && this.missingPoseFrames < POSE_HOLD_FRAMES) {
          this.missingPoseFrames += 1
          pose = cloneLandmarks(this.previousPose)
        } else {
          this.previousPose = null
          this.missingPoseFrames = 0
        }
      })
    }

    this.lastInferenceAt = now
    this.inferenceFrames += 1
    if (now - this.lastFpsAt >= 1000) {
      this.inferenceFps = (this.inferenceFrames * 1000) / Math.max(1, now - this.lastFpsAt)
      this.inferenceFrames = 0
      this.lastFpsAt = now
    }

    this.latest = {
      timestamp: now,
      hands: [],
      handsDetected: false,
      pose,
      inferenceFps: this.inferenceFps,
      inferenceMs: performance.now() - startedAt,
    }
    return this.latest
  }

  setInferenceQuality(quality: InferenceQuality) {
    if (this.inferenceQuality === quality) return
    const preset = INFERENCE_QUALITY_PRESETS[quality]
    this.inferenceQuality = quality
    this.canvas.width = preset.width
    this.canvas.height = preset.height
    this.lastVideoTime = -1
  }

  close() {
    this.poseLandmarker?.close()
    this.poseLandmarker = null
    this.state = 'idle'
    this.previousPose = null
    this.missingPoseFrames = 0
    this.lastVideoTime = -1
  }

  private async createLandmarkers(delegate: 'GPU' | 'CPU') {
    this.poseLandmarker?.close()
    const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm')
    this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: '/models/pose_landmarker_lite.task', delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.62,
        minPosePresenceConfidence: 0.58,
        minTrackingConfidence: 0.72,
        outputSegmentationMasks: false,
    })
  }
}

function cloneLandmarks(landmarks: NormalizedLandmark[]) {
  return landmarks.map((landmark) => ({ ...landmark }))
}

function smoothLandmarks(current: NormalizedLandmark[], previous: NormalizedLandmark[] | null) {
  if (!previous || previous.length !== current.length) return cloneLandmarks(current)
  return current.map((landmark, index) => {
    const last = previous[index]
    const movement = Math.hypot(landmark.x - last.x, landmark.y - last.y, landmark.z - last.z)
    const motionRatio = Math.min(1, movement / POSE_FAST_MOTION_DISTANCE)
    const alpha = POSE_SMOOTHING_MIN_ALPHA
      + (POSE_SMOOTHING_MAX_ALPHA - POSE_SMOOTHING_MIN_ALPHA) * motionRatio
    return {
      ...landmark,
      x: last.x + (landmark.x - last.x) * alpha,
      y: last.y + (landmark.y - last.y) * alpha,
      z: last.z + (landmark.z - last.z) * alpha,
    }
  })
}
