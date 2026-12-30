---
name: sound
description: Where the game sounds come from, how recordings are cut, and which sources were ruled out
keywords: [audio, sound, mp3, recordings, pixabay, envato, footsteps, loop, ffmpeg]
source: project owner supplied the recordings on 2026-12-30
updated: 2026-12-31
---

### Rule / Fact
- The owner puts original recordings in `audio-sources/`. `bun run recordings` cuts them into `public/audio`. Everything in `public` ships with the game, so originals must not stay there.
- Sounds without a recording are synthesized with `bun run samples`.
- `src/audio/sound-files.ts` lists every file and its takes. A unit test compares it with the folder.

- Sounds must match actions (owner, 2026-12-31): steps come from real movement in `src/audio/footfalls.ts`, never from a timer.

### Why
- The originals weigh 18 MB, the cut files about 3 MB.
- Envato "footstep echo" was checked: page 1 has only wood and concrete floors, no forest ground. Steps are synthesized leaves with an echo from the sound bank.
- The recording "Chinatown bass beat loop" is not used: it is music with a beat, and the game has no music.

### How to apply
- Give a new sound the mean level of the sound that it replaces, then the mix stays balanced.
- MP3 loops carry 0.25 s of themselves at both ends, because encoders add silence. `startLoop` skips it.
- Credits of new recordings go to `public/assets/LICENSE.md`.

Related: [[game-direction]]
