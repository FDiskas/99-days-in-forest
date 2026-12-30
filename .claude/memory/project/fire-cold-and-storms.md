---
name: fire-cold-and-storms
description: Decided look of the safe zone, rules of the cold and rules of storms
keywords: [campfire, safe zone, ember ring, cold, freeze, storm, rain, wind, weather, fuel]
source: project owner, request and answers of 2026-12-31
updated: 2026-12-31
---

### Rule / Fact
Decided by the owner:
- A thin, uneven ring of glowing embers shows the exact edge of the safe zone.
- Without a fire the cold hurts only at night or in a storm. It is slow and it can kill.
- A storm has rain, strong wind, a dark sky and sound. It burns the fuel about 3 times faster, so the zone shrinks. More fuel fixes it.

Implementation choices: 0.4 health per second, storms on 40 % of the days from day 2, 50-90 s long.

### Why
- Offered and not chosen: a warm tint of the ground, a ring only near the edge, cold on calm days, cold that cannot kill, a zone that shrinks without burning fuel, lightning and thunder.

### How to apply
- `src/domain/weather.ts` derives storms from the seed and the day. They are not in the save or in network messages.
- Tests that need full health at night must give the campfire fuel.
- Ground decals need `terrainHeight` (the drawn triangles), not `heightAt`, or parts of them sink into the ground.

Related: [[game-direction]], [[crafting-and-structures]]
