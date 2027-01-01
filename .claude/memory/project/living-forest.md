---
name: living-forest
description: Decided rules of landmarks, enemy loot, new raiders, special nights, the radio finale and co-op signals
keywords: [landmark, radio, siege, rescue, finale, loot, pelt, bone, part, coat, trap, bell, javelin, thrower, brute, chief, blood moon, frost, fog, wave, point, chat]
source: project owner, answers of 2026-12-31
updated: 2027-01-01
---

### Rule / Fact
Decided by the owner:
- No hunger and no food. Enemies drop pelts, bones and rare parts, never meat.
- Materials take places in the bag, like fuel.
- Recipes from materials: warm coat, spike trap, alarm bell, throwing spears.
- The player calls the final siege by radio, from day 30 on. Night 99 starts it in any case. The game can go on after the rescue.
- Fences stay unbreakable. The thrower attacks over them, so a closed ring is no longer fully safe.
- Co-op gets communication only: wave, point with the finger, text chat.

### Why
- Offered and not chosen: a separate stock for materials, a siege only on night 99 (about 8 hours of play), map pings, a team summary at dawn.
- Before this, a player had no new goals after about day 10-15, and a closed fence ring stopped every threat.

### How to apply
- Rare parts must stay renewable (brutes and chiefs drop them), or bells could use up the parts for the radio.
- Special nights come from the seed, like storms. They are not in the save.
- Smoke of landmarks must be much darker than the clouds by day and lit at night; a middle grey is drawn but nobody sees it. Its distance comes from `camera.far`. `PlayerCamera.reach` is the corner distance and lies behind the far limit.
- `scripts/e2e.ts` passes its arguments on: `bun run e2e menu --workers=1` runs one file in one window. Set `PLAYWRIGHT_GPU=1`, or the processor draws the picture.

Related: [[game-direction]], [[crafting-and-structures]], [[fire-cold-and-storms]], [[multiplayer-and-webgpu]]
