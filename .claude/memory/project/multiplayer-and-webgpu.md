---
name: multiplayer-and-webgpu
description: Decided multiplayer model (P2P co-op, revive rules) and the move of rendering to WebGPU with simulated fire
keywords: [multiplayer, co-op, peerjs, webrtc, room code, revive, death, webgpu, tsl, fire, volumetric]
source: project owner, answers of 2026-12-30
updated: 2026-12-31
---

### Rule / Fact
- Multiplayer is peer-to-peer over WebRTC with a short room code. The host's browser runs the only simulation. PeerJS and its free public server connect the players.
- Co-op for up to 4 players in one forest with one campfire. No friendly fire. Packs and raids grow with the number of players.
- A player without health is down. A friend can revive them with E for 60 seconds. After that they return at dawn if the campfire burns. The game ends when nobody stands.
- The renderer is WebGPU. Custom shaders are written in TSL. The campfire is a GPU fluid simulation like the three.js example webgpu_volume_fire.

### Why
- The game is a static site on GitHub Pages, so an own WebSocket server was rejected. Copy-paste signaling was rejected as awkward.
- Friendly fire, 8 players, free respawn and permanent death were offered and not chosen.
- A WebGL2 port of the fluid simulation was recommended because it avoids the shader rewrite. The owner chose WebGPU.

### How to apply
- Do not add GLSL or `onBeforeCompile`: WebGPURenderer ignores both.
- Do not switch `castShadow` or light visibility during play: each change rebuilds every shader (freeze of 1–1.5 s). Set the intensity to 0 instead.
- Do not calculate noise inside a ray loop: software WebGL 2 hangs on it. Use `src/render/fire/noise-texture.ts`.
- Do not add or remove lights during play, for the same reason. Torches share a fixed pool of lights per detail level, see [[quality-and-flame-light]].
- Start Playwright from PowerShell in `C:\...` with a capital drive letter. From Git Bash with `c:` it fails with "did not expect test() to be called here".
- `vite preview` holds a lock: stop other previews of this project before `bun run e2e`.
- Attach a camera to a friend only through `companionPlace` (the drawn body). The position in the state jumps with every network message.
- The host limits the height that a guest reports (`altitudeOf` in `src/net/host-session.ts`). Everything that can carry a player needs its height there, or friends look sunk into it.
- Tool upgrades from chests go to the whole team, other loot to the finder. This was an implementation choice, not an answer of the owner.
- Single-player rules must not change when multiplayer rules change. With one player, "nobody stands" is the old permanent death.

Related: [[game-direction]]
