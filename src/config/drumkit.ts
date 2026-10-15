// Drum Rack: bottom-left first, left-to-right, then upwards.
export const DRUM_SAMPLES = [
  { pitch: 36, name: 'Kick 909 DMX', fileName: 'Kick 909 DMX 2.wav', pattern: 0 },
  { pitch: 37, name: 'Snap Fingers', fileName: 'Snap Fingers SP.wav', pattern: 1 },
  { pitch: 38, name: 'Clap Layered', fileName: 'Clap Layered.wav', pattern: 2 },
  { pitch: 39, name: 'Wood Block', fileName: 'Wood Block DMX Vinyl.wav', pattern: 7 },
  { pitch: 40, name: 'Snare Vintage', fileName: 'Snare Vintage DM.wav', pattern: 1 },
  { pitch: 41, name: 'Kick Mule Hit', fileName: 'Kick Mule Hit.wav', pattern: 0 },
  { pitch: 42, name: 'Hihat Closed Vintage', fileName: 'Hihat Closed Vintage DM.wav', pattern: 3 },
  { pitch: 43, name: 'Guitar Jazz', fileName: 'Guitar Jazz Mute C3.wav', pattern: 14 },
  { pitch: 44, name: 'Hihat Closed Accent', fileName: 'Hihat Closed DM Accent.wav', pattern: 3 },
  { pitch: 45, name: 'Tom 808 DMX', fileName: 'Tom 808 DMX.wav', pattern: 9 },
  { pitch: 46, name: 'Hihat Open DM', fileName: 'Hihat Open DM Vintage.wav', pattern: 4 },
  { pitch: 47, name: 'Tom 808 Hi DMX', fileName: 'Tom 808 Hi DMX.wav', pattern: 8 },
  { pitch: 48, name: 'Synth Prism Dmin', fileName: 'Synth Prism Dmin 2.wav', pattern: 7 },
  { pitch: 49, name: 'Synth Prism Emin', fileName: 'Synth Prism Emin 2.wav', pattern: 12 },
  { pitch: 50, name: 'Crash 808 Prommer', fileName: 'Crash 808 Prommer.wav', pattern: 6 },
  { pitch: 51, name: 'Shaker DMX Vinyl', fileName: 'Shaker DMX Vinyl 2.wav', pattern: 11 },
].map(sample => ({ ...sample, url: `/drumkit/${encodeURIComponent(sample.fileName)}` }))

export const drumSampleForPitch = (pitch: number) => DRUM_SAMPLES.find(sample => sample.pitch === pitch)
