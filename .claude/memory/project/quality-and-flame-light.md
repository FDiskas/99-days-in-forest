---
name: quality-and-flame-light
description: Decided reach of the firelight, flame shadows, what low quality leaves out, and the tilt-shift picture of the pause
keywords: [quality, low, high, detail, fire, torch, light, shadow, point light, fog, halo, tilt-shift, pause, miniature, msaa]
source: project owner, request and answers of 2026-12-31
updated: 2026-12-31
---

### Rule / Fact
Decided by the owner:
- On high quality the campfire, the torches and all that they light are visible through the fog to about 120 m. The dark forest and enemies in the dark stay as hard to see as before.
- The campfire and the 4 nearest torches throw moving shadows. Torches further away give light without shadows.
- Low quality needs large savings, also with simpler trees.
- The pause shows the same view with a tilt-shift effect. The camera does not move.

Implementation choices: `DETAILS` in `src/render/detail.ts` lists what each level draws. Auto starts at `finest` on a real graphics card and at `fine` (no flame shadows) on phones and WebGL 2, and goes down when frames are slow.

### Why
- Offered and not chosen: light only inside the 46 m of fog, less fog for everything, shadows of fewer flames, a raised camera in the pause.
- A point light draws its surroundings six times. So one light at most is refreshed in a frame, 30 times per second when somebody moves near it and twice per second when nobody does.

### How to apply
- The number of lights and `castShadow` change only in `setDetail`. The change rebuilds shaders: a freeze of 0.15-0.3 s, once up to 0.7 s.
- `src/render/layers.ts` has own layers for shadows of the sun and of flames. An object that only one of them needs belongs there.
- MSAA is switched on the render target of the scene pass. The material of the fire needs the changed own property `depthSamples`, or three.js uses the old shader again and WebGPU reports a wrong sample count.
- The head of a torch throws no shadow, because the flame above it would paint a large dark disc.

Related: [[render-performance]], [[multiplayer-and-webgpu]], [[fire-cold-and-storms]]
