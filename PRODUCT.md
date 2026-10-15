# Dance2Music

Dance2Music is a browser performance workbench that translates body motion into browser-played drum samples. Rhythm percussion is the default and primary mode. It supports Chinese classical dance, gentle modern dance, and rhythm percussion. The surface serves one task: choose a dance style, preview a camera or test video, connect a MIDI destination, and perform or record.

Preserve the original AirMusic camera-first workbench identity. The standalone app has no AirDJ or virtual-instrument navigation. Pose inference, trails, rhythm curves, MIDI telemetry, recording and export remain available without a physical MIDI destination. Rhythm audio uses the 16 original Planet Kit WAVs through Web Audio, unlocked by an explicit click. MIDI remains an internal recording/export format in this mode; the two auxiliary dance modes retain optional external MIDI output.

Primary platform: web, desktop Chrome/Edge; responsive controls for narrow screens. Localhost or HTTPS is required for camera and MIDI access. Rhythm configuration can be persisted by the local Vite server; static hosting provides runtime editing and downloads only.
