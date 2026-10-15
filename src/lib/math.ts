import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import type { StagePoint } from '../types/performance'

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))

export const mapRange = (
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number,
) => outMin + clamp((value - inMin) / (inMax - inMin)) * (outMax - outMin)

export const distance = (a: StagePoint, b: StagePoint) => Math.hypot(a.x - b.x, a.y - b.y)

export const landmarkPoint = (landmark: NormalizedLandmark): StagePoint => ({
  x: landmark.x,
  y: landmark.y,
  z: landmark.z,
})

export function palmScale(landmarks: NormalizedLandmark[]) {
  return Math.max(0.03, distance(landmarkPoint(landmarks[0]), landmarkPoint(landmarks[9])))
}

export function pinchRatio(landmarks: NormalizedLandmark[], finger = 8) {
  return distance(landmarkPoint(landmarks[4]), landmarkPoint(landmarks[finger])) / palmScale(landmarks)
}

export function handCenter(landmarks: NormalizedLandmark[]): StagePoint {
  const ids = [0, 5, 9, 13, 17]
  return ids.reduce(
    (point, id) => ({ x: point.x + landmarks[id].x / ids.length, y: point.y + landmarks[id].y / ids.length }),
    { x: 0, y: 0 },
  )
}

export function handRotation(landmarks: NormalizedLandmark[]) {
  const wrist = landmarks[0]
  const middle = landmarks[12]
  const screenAngle = Math.atan2(middle.y - wrist.y, middle.x - wrist.x)
  const fromVertical = screenAngle + Math.PI / 2
  return Math.atan2(Math.sin(fromVertical), Math.cos(fromVertical))
}

export function vectorSpeed(current: StagePoint, previous: StagePoint | undefined, dtMs: number) {
  if (!previous || dtMs <= 0) return 0
  return distance(current, previous) / (dtMs / 1000)
}

export function signedDistanceToLine(point: StagePoint, a: StagePoint, b: StagePoint) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = Math.hypot(dx, dy) || 1
  return ((point.x - a.x) * dy - (point.y - a.y) * dx) / length
}

export function projectOnLine(point: StagePoint, a: StagePoint, b: StagePoint) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const denom = dx * dx + dy * dy || 1
  return clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / denom)
}

export function crossedLine(
  current: StagePoint,
  previous: StagePoint | undefined,
  a: StagePoint,
  b: StagePoint,
  threshold = 0.018,
) {
  if (!previous) return false
  const before = signedDistanceToLine(previous, a, b)
  const after = signedDistanceToLine(current, a, b)
  const projection = projectOnLine(current, a, b)
  return before * after <= 0 && Math.abs(before - after) > threshold && projection > 0 && projection < 1
}

export function segmentIntersection(
  a: StagePoint,
  b: StagePoint,
  c: StagePoint,
  d: StagePoint,
  epsilon = 1e-6,
): StagePoint | null {
  const rx = b.x - a.x
  const ry = b.y - a.y
  const sx = d.x - c.x
  const sy = d.y - c.y
  const denominator = rx * sy - ry * sx
  if (Math.abs(denominator) <= epsilon) return null

  const qx = c.x - a.x
  const qy = c.y - a.y
  const bowAmount = (qx * sy - qy * sx) / denominator
  const stringAmount = (qx * ry - qy * rx) / denominator
  if (bowAmount < -epsilon || bowAmount > 1 + epsilon || stringAmount < -epsilon || stringAmount > 1 + epsilon) return null

  return {
    x: a.x + rx * clamp(bowAmount),
    y: a.y + ry * clamp(bowAmount),
  }
}

export function quantize(value: number, steps: number) {
  return Math.round(clamp(value) * (steps - 1))
}
