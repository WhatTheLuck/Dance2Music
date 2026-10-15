export interface DanceSettings {
  showTrailLines: boolean
  showTrailDots: boolean
  trailLifetimeMs: number
  trailMaxPoints: number
  trailLineWidth: number
  trailDotSize: number
  movementThreshold: number
  noteRestFrames: number
  patternRestFrames: number
  movementBufferLength: number
  melodyVelocity: number
  noteLambda: number
  patternSpeed: number
  patternStartDelayMs: number
}

export const DEFAULT_DANCE_SETTINGS: DanceSettings = {
  showTrailLines: true,
  showTrailDots: true,
  trailLifetimeMs: 2600,
  trailMaxPoints: 84,
  trailLineWidth: 5.4,
  trailDotSize: 4.3,
  movementThreshold: 10,
  noteRestFrames: 10,
  patternRestFrames: 50,
  movementBufferLength: 100,
  melodyVelocity: 60,
  noteLambda: 0.1,
  patternSpeed: 0.5,
  patternStartDelayMs: 1000,
}
