---
name: game-direction
description: Decided horror style, difficulty, day length and animal models of the game
keywords: [horror, difficulty, easy, medium, hard, predator growth, fire distance, balance, day length, wolves, spawn distance, models, procedural-animals]
source: project owner, answers of 2026-12-30, 2026-12-31 and 2027-01-01
updated: 2027-01-01
---

### Rule / Fact
- Fear comes from violent attacks: packs strike often, with strong hit effects, loud sounds and sudden charges. Slow stalking dread and an unkillable monster were offered and not chosen.
- Difficulty is "tense but fair": limited sprint stamina, a visible warning before every attack, a small first raid, a guaranteed spear near camp. "Harsh" and "relaxed" were not chosen.
- The player chooses a difficulty for each new forest. Easy: no throwers, no giants, sprinting is free. Medium: throwers, no giants. Hard: everything. On easy and medium the chief comes only in the last wave of the siege.
- Wolves and bears start with half of their health and damage on day 1 and reach full strength on day 20, on every difficulty.
- While all players are inside the ring of embers, animals stay 20 m outside it and do not rush at it.
- One day lasts 5 minutes: 3 of daylight and 2 of night. Old saves are converted and keep their day number.
- Predators never appear closer than 150 m to any player (`predatorSpawnDistance`). This covers new forests and packs. Wild humans are not predators: raids still start 42–52 m from the fire.
- Animals come from the MIT library procedural-animals, pinned to one commit.

### Why
The owner found the earlier version not scary, unrealistic and unbalanced.

- Wolves that came up to the ring felt too close. Smaller gaps with rushes to the edge (14 m and 9 m) were offered and not chosen.

### How to apply
- `recruit` in `src/domain/spawns.ts` puts an ordinary human in place of a missing enemy. A stand-in for a giant or chief carries the radio part, so parts stay renewable.
- Saves without a difficulty are hard. First-time players get medium.
- The rule values depend on the day: use `enemyStats(enemy, day)`, never `ENEMY_STATS` directly.
- All balance numbers live in `src/config.ts`. Put new ones there, not in the domain files.
- Hunters appear beyond their smell range (80 m), so `isOnDistantTrail` makes them follow the player. The lost-trail distance must stay larger than the spawn distance, or packs vanish at once.
- Keep every enemy blow announced by a wind-up that can be dodged.
- After a change of reach, speed, damage or health, simulate fights with `tests/unit/fighter.ts` at several dodge chances. A careful player should survive, a passive one should not.
- The library draws with GLSL, which WebGPURenderer ignores. `src/render/actors/animal-coat/` replaces its materials with TSL. Check that folder after each update of the library or three.js.
