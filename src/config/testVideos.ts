export interface TestVideoOption {
  label: string
  fileName: string
  url: string
}

const TEST_VIDEO_FILES = [
  'video4.mp4',
  '1505229151-1-192.mp4',
  '163079838-1-192.mp4',
  '202601598-1-208.mp4',
  '213405695-1-208.mp4',
  '28016445669-1-192.mp4',
  '29034875649-1-192.mp4',
  '388490055_da2-1-192.mp4',
  '844335127-1-208.mp4',
] as const

export const TEST_VIDEOS: TestVideoOption[] = TEST_VIDEO_FILES.map((fileName, index) => ({
  label: `测试视频 ${index + 1}`,
  fileName,
  url: `/video/${encodeURIComponent(fileName)}`,
}))

export const DEFAULT_TEST_VIDEO_URL = TEST_VIDEOS[0].url
