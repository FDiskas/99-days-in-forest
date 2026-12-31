---
name: render-performance
description: Rules that keep frames cheap - one draw per shape, culling per copy, draw order, few scene objects, and how to measure with GPUTimer
keywords: [performance, fps, draw calls, culling, instancing, scatter, overdraw, sky, clouds, benchmark, gputimer]
updated: 2026-12-31
---

### Rule / Fact
- `src/render/scatter.ts` draws trees and rocks: one instanced draw per shape, filled in each frame with the copies inside the camera, sorted from near to far. Shadows have their own copies on `SHADOW_ONLY_LAYER`, filled from the box of the light.
- `DRAW_ORDER` in `src/render/layers.ts` draws what stands in front first, and the ground and the sky last.
- Chests and loot leave the scene when they are outside the view (`src/render/props.ts`). `joinParts` gives a model one mesh per material.
- The clouds lie on a curved layer (`cloudPlace` in `src/render/sky.ts`).

### Why
- On an RTX 4080 the processor was the limit: three.js walks every object of the scene in each frame, also invisible ones. 6264 meshes cost about as much as the drawing.
- Tiles of instances all have their origin at 0, so three.js could not sort them, and hidden leaves were painted.
- A clamp of the height in the cloud coordinates made vertical bars above the horizon.
- The fur of wolves is most of the triangles of a night fight (3.4 of 5 million). It was left alone, because fewer layers or a simpler body change the look.

### How to apply
- `visible = false` does not save the walk through the scene. Use `removeFromParent()` for many far objects.
- A mesh of `Scatter` that throws no shadow in the main layer is correct: its shadow comes from the second set.
- Measure with `new GPUTimer(renderer)`: `trackTimestamp` does not exist any more in r188. Start Chrome with `--disable-frame-rate-limit --disable-gpu-vsync`.

Related: [[trees]], [[multiplayer-and-webgpu]], [[quality-and-flame-light]]
