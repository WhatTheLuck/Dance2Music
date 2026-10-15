export const CAMERA_RESOLUTION_PRESETS = {
  smooth: { width: 640, height: 360, label: '流畅', shortLabel: '360P' },
  hd: { width: 1280, height: 720, label: '高清', shortLabel: '720P' },
  fullHd: { width: 1920, height: 1080, label: '超清', shortLabel: '1080P' },
} as const

export type CameraResolution = keyof typeof CAMERA_RESOLUTION_PRESETS

export const DEFAULT_CAMERA_RESOLUTION: CameraResolution = 'fullHd'
