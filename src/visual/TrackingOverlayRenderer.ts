import { PoseLandmarker } from '@mediapipe/tasks-vision'
import type { DanceSettings } from '../config/dance'
import { RHYTHM_LIMBS, type RhythmDetectionTarget, type RhythmPercussionSettings } from '../config/rhythmPercussion'
import type { RhythmPercussionVisualState } from '../engines/RhythmPercussionEngine'
import { landmarkPoint } from '../lib/math'
import type { DanceStyle, StagePoint, TrackingFrame } from '../types/performance'
interface OverlayInput {
  canvas: HTMLCanvasElement; video: HTMLVideoElement; videoFit: 'cover' | 'contain'; frame: TrackingFrame
  danceStyle: DanceStyle; danceSettings: DanceSettings; rhythm: RhythmPercussionVisualState; rhythmSettings: RhythmPercussionSettings
}
interface Projection {
  width: number
  height: number
  point: (point: StagePoint) => StagePoint
}
const ACCENT = '#b8ff27'
type TrailPoint = StagePoint & { createdAt: number }
export class TrackingOverlayRenderer {
  private trails = new Map<number, TrailPoint[]>()
  private lastTrailTimestamp = -1
draw(input: OverlayInput) {
    const { canvas, video, frame } = input
    const rect = canvas.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio, 1.5)
    const targetWidth = Math.round(rect.width * dpr)
    const targetHeight = Math.round(rect.height * dpr)
    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth
      canvas.height = targetHeight
    }
    const context = canvas.getContext('2d')
    if (!context) return
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    context.clearRect(0, 0, rect.width, rect.height)
    const projection = createMediaProjection(rect.width, rect.height, video.videoWidth || 16, video.videoHeight || 9, input.videoFit)

    this.drawLandmarks(context, frame, projection, input.danceStyle, input.danceSettings)
    if (input.danceStyle === 'rhythm') {
      this.drawRhythmPercussion(context, projection, input.rhythm, input.rhythmSettings, frame.timestamp)
    }
  }

private drawLandmarks(context: CanvasRenderingContext2D, frame: TrackingFrame, projection: Projection, danceStyle: DanceStyle, danceSettings: DanceSettings) {
    context.lineCap = 'round'
    if (frame.pose) {
      context.strokeStyle = 'rgba(184, 255, 39, .38)'
      context.lineWidth = 1.5
      PoseLandmarker.POSE_CONNECTIONS.forEach(({ start, end }) => {
        const a = frame.pose?.[start]
        const b = frame.pose?.[end]
        if (!a || !b || (a.visibility ?? 1) < .35 || (b.visibility ?? 1) < .35) return
        const pa = projection.point(landmarkPoint(a)); const pb = projection.point(landmarkPoint(b))
        context.beginPath(); context.moveTo(pa.x, pa.y); context.lineTo(pb.x, pb.y); context.stroke()
      })
      frame.pose.forEach((landmark, index) => {
        if ((landmark.visibility ?? 1) < .35) return
        const point = projection.point(landmarkPoint(landmark))
        const isControlPoint = [11, 12, 15, 16, 23, 24, 27, 28].includes(index)
        const rhythmLimb = danceStyle === 'rhythm' ? RHYTHM_LIMBS.find((limb) => limb.landmark === index) : undefined
        context.fillStyle = rhythmLimb?.color ?? (isControlPoint ? ACCENT : 'rgba(239, 246, 241, .86)')
        context.beginPath(); context.arc(point.x, point.y, rhythmLimb ? 5.2 : isControlPoint ? 3.7 : 2.25, 0, Math.PI * 2); context.fill()
      })
    }
    if (danceStyle !== 'rhythm') this.drawTrails(context, frame, projection, danceSettings)
  }

private drawRhythmPercussion(
    context: CanvasRenderingContext2D,
    projection: Projection,
    state: RhythmPercussionVisualState,
    settings: RhythmPercussionSettings,
    frameTimestamp: number,
  ) {
    const width = projection.width
    const height = projection.height
    const rightWidth = Math.max(104, Math.min(164, width * 0.18))
    const topHeight = Math.max(116, Math.min(176, height * 0.27))
    const gap = 10
    const right = { x: width - rightWidth - 14, y: 14, width: rightWidth, height: Math.max(90, height - topHeight - gap - 28) }
    const top = { x: 14, y: 14, width: Math.max(80, right.x - gap - 14), height: topHeight }
    const oldest = frameTimestamp - settings.historyMs
    const signals: Array<{ id: RhythmDetectionTarget; label: string }> = [
      { id: 'position', label: 'POS' },
      { id: 'speed', label: 'VEL' },
      { id: 'acceleration', label: 'ACC' },
    ]

    context.save()
    context.lineJoin = 'round'
    context.lineCap = 'round'
    this.drawRhythmPanel(context, top.x, top.y, top.width, top.height)
    this.drawRhythmPanel(context, right.x, right.y, right.width, right.height)

    const rowHeight = top.height / signals.length
    signals.forEach((signal, signalIndex) => {
      const rowTop = top.y + rowHeight * signalIndex
      if (signalIndex > 0) {
        context.strokeStyle = 'rgba(239, 246, 241, .1)'
        context.lineWidth = 1
        context.beginPath()
        context.moveTo(top.x, rowTop)
        context.lineTo(top.x + top.width, rowTop)
        context.stroke()
      }
      context.fillStyle = 'rgba(239, 246, 241, .48)'
      context.font = "600 8px 'JetBrains Mono Variable', monospace"
      context.textAlign = 'left'
      context.fillText(signal.label, top.x + 7, rowTop + 11)
      RHYTHM_LIMBS.forEach((limb) => {
        if (!settings.visibleLimbs[limb.id]) return
        const samples = state.samples[limb.id]
        context.strokeStyle = limb.color
        context.globalAlpha = 0.72
        context.lineWidth = 1.35
        context.beginPath()
        samples.forEach((sample, index) => {
          const x = top.x + ((sample.timestamp - oldest) / settings.historyMs) * top.width
          const y = rowTop + rowHeight - 5 - sample[signal.id] * (rowHeight - 10)
          if (index === 0) context.moveTo(x, y)
          else context.lineTo(x, y)
        })
        context.stroke()
      })
      state.markers.filter((marker) => marker.target === signal.id).forEach((marker) => {
        if (!settings.visibleLimbs[marker.limb]) return
        const limb = RHYTHM_LIMBS.find((item) => item.id === marker.limb)
        if (!limb) return
        const x = top.x + ((marker.timestamp - oldest) / settings.historyMs) * top.width
        context.save()
        context.globalAlpha = marker.detector === 'peak' ? 0.82 : 0.58
        context.strokeStyle = limb.color
        context.lineWidth = marker.detector === 'peak' ? 1.6 : 1
        context.setLineDash(marker.detector === 'threshold' ? [3, 3] : [])
        context.beginPath()
        context.moveTo(x, rowTop + 3)
        context.lineTo(x, rowTop + rowHeight - 3)
        context.stroke()
        context.restore()
      })
    })

    const rightSignals = signals.filter((signal) => signal.id === 'position')
    const laneWidth = right.width / rightSignals.length
    rightSignals.forEach((signal, signalIndex) => {
      const laneLeft = right.x + laneWidth * signalIndex
      if (signalIndex > 0) {
        context.strokeStyle = 'rgba(239, 246, 241, .1)'
        context.lineWidth = 1
        context.beginPath()
        context.moveTo(laneLeft, right.y)
        context.lineTo(laneLeft, right.y + right.height)
        context.stroke()
      }
      context.fillStyle = 'rgba(239, 246, 241, .48)'
      context.font = "600 8px 'JetBrains Mono Variable', monospace"
      context.textAlign = 'center'
      context.fillText(signal.label, laneLeft + laneWidth / 2, right.y + 11)
      RHYTHM_LIMBS.forEach((limb) => {
        if (!settings.visibleLimbs[limb.id]) return
        context.strokeStyle = limb.color
        context.globalAlpha = 0.64
        context.lineWidth = 1.15
        context.beginPath()
        state.samples[limb.id].forEach((sample, index) => {
          const x = laneLeft + 4 + sample[signal.id] * (laneWidth - 8)
          const y = right.y + right.height - ((sample.timestamp - oldest) / settings.historyMs) * right.height
          if (index === 0) context.moveTo(x, y)
          else context.lineTo(x, y)
        })
        context.stroke()
      })
      state.markers.filter((marker) => marker.target === signal.id).forEach((marker) => {
        if (!settings.visibleLimbs[marker.limb]) return
        const limb = RHYTHM_LIMBS.find((item) => item.id === marker.limb)
        if (!limb) return
        const y = right.y + right.height - ((marker.timestamp - oldest) / settings.historyMs) * right.height
        context.save()
        context.globalAlpha = marker.detector === 'peak' ? 0.82 : 0.58
        context.strokeStyle = limb.color
        context.lineWidth = marker.detector === 'peak' ? 1.6 : 1
        context.setLineDash(marker.detector === 'threshold' ? [3, 3] : [])
        context.beginPath()
        context.moveTo(laneLeft + 3, y)
        context.lineTo(laneLeft + laneWidth - 3, y)
        context.stroke()
        context.restore()
      })
    })

    context.globalAlpha = 1
    RHYTHM_LIMBS.forEach((limb, index) => {
      if (!settings.visibleLimbs[limb.id]) return
      context.fillStyle = limb.color
      context.font = "700 8px 'JetBrains Mono Variable', monospace"
      context.textAlign = 'left'
      context.fillText(`${limb.shortLabel} ${limb.label}`, top.x + 36 + index * 62, top.y + 11)
    })

    const now = performance.now()
    state.hits.forEach((hit) => {
      const limb = RHYTHM_LIMBS.find((item) => item.id === hit.limb)
      if (!limb) return
      const point = projection.point(hit.point)
      const age = Math.max(0, now - hit.timestamp)
      const progress = Math.min(1, age / 720)
      context.globalAlpha = (1 - progress) * 0.9
      context.strokeStyle = limb.color
      context.lineWidth = 1.8
      context.beginPath()
      context.arc(point.x, point.y, 12 + progress * 54 * hit.strength, 0, Math.PI * 2)
      context.stroke()
    })
    context.restore()
  }

private drawRhythmPanel(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
    context.fillStyle = 'rgba(7, 10, 8, .58)'
    context.strokeStyle = 'rgba(239, 246, 241, .16)'
    context.lineWidth = 1
    context.beginPath()
    context.roundRect(x, y, width, height, 10)
    context.fill()
    context.stroke()
  }

private drawTrails(context: CanvasRenderingContext2D, frame: TrackingFrame, projection: Projection, settings: DanceSettings) {
    const now = performance.now()
    ;[15, 16, 27, 28].forEach((id) => {
      let trail = (this.trails.get(id) ?? []).filter((point) => now - point.createdAt < settings.trailLifetimeMs)
      const landmark = frame.pose?.[id]
      if (landmark && frame.timestamp !== this.lastTrailTimestamp && (landmark.visibility ?? 1) >= 0.45) {
        trail.push({ ...landmarkPoint(landmark), createdAt: now })
      }
      if (trail.length > settings.trailMaxPoints) trail = trail.slice(-settings.trailMaxPoints)
      this.trails.set(id, trail)
      context.save()
      context.globalCompositeOperation = 'lighter'
      for (let index = 1; index < trail.length; index += 1) {
        const previous = projection.point(trail[index - 1])
        const current = projection.point(trail[index])
        const life = Math.max(0, 1 - (now - trail[index].createdAt) / settings.trailLifetimeMs)
        const alpha = Math.pow(life, 0.58)
        if (settings.showTrailLines) {
          context.strokeStyle = `rgba(184, 255, 39, ${alpha * 0.72})`
          context.lineWidth = settings.trailLineWidth * (0.22 + alpha)
          context.beginPath()
          context.moveTo(previous.x, previous.y)
          context.lineTo(current.x, current.y)
          context.stroke()
        }
        if (settings.showTrailDots && index % 3 === 0) {
          context.fillStyle = `rgba(238, 255, 208, ${alpha * 0.78})`
          context.beginPath()
          context.arc(current.x, current.y, settings.trailDotSize * (0.35 + alpha * 0.65), 0, Math.PI * 2)
          context.fill()
        }
      }
      context.restore()
    })
    if (frame.pose && frame.timestamp !== this.lastTrailTimestamp) this.lastTrailTimestamp = frame.timestamp
  }
}
function createMediaProjection(
  stageWidth: number,
  stageHeight: number,
  sourceWidth: number,
  sourceHeight: number,
  fit: 'cover' | 'contain',
): Projection {
  const scale = fit === 'contain'
    ? Math.min(stageWidth / sourceWidth, stageHeight / sourceHeight)
    : Math.max(stageWidth / sourceWidth, stageHeight / sourceHeight)
  const renderedWidth = sourceWidth * scale
  const renderedHeight = sourceHeight * scale
  const offsetX = (stageWidth - renderedWidth) / 2
  const offsetY = (stageHeight - renderedHeight) / 2
  return {
    width: stageWidth,
    height: stageHeight,
    point: (point) => ({
      x: offsetX + point.x * renderedWidth,
      y: offsetY + point.y * renderedHeight,
      z: point.z,
    }),
  }
}