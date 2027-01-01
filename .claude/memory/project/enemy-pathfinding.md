---
name: enemy-pathfinding
description: How enemies find ways around trees, landmarks, fences and the fire, and the traps that made them stand still
keywords: [enemy, pathfinding, way, detour, distance field, stuck, trunk, landmark, fence, gap, firelight, steering]
source: project owner, request of 2027-01-02
updated: 2027-01-02
---

### Rule / Fact
- `Barriers.detour` (`src/domain/barriers.ts`) gives the next point to walk to. It reads a distance field around the goal (`src/domain/distance-field.ts`).
- `surroundingsOf` (`src/domain/surroundings.ts`) tells the field what is round: trunks, landmark walls and the campfire. For animals the whole firelight counts, so they run around it.
- A field of 1 m cells comes first. A field of 0.5 m cells is built only when the first one shows no way.
- Goals further than 40 m get a stage 30 m ahead.

### Why
- Before, the field knew only fences. Trees and landmarks had only a local turn, so enemies got stuck for good in corners and in gaps of rings next to a tree, and animals ran into the firelight and out again.
- Small cells everywhere were ruled out: four times as many cells for each metre that a player moves.

### How to apply
- Call `barriers.forgetWays()` when a tree falls or grows. Changes of structures and gates are noticed by `sync`.
- An enemy keeps a chosen point for 45 ticks (`PATIENCE`). Without it, an enemy between two almost equal ways stands still. This memory is not in the save.
- Choose the side of a trunk from the position of the enemy, not from a point ahead: that point can lie behind the middle of a thin trunk, and the side then flips in every tick.
- When no way exists, enemies walk straight to the goal and wait at the fence. That is intended, see [[crafting-and-structures]].
- Gaps that are less than about 0.3 m wider than a body can still count as closed.
- After a change, simulate hundreds of chases in different forests. Single scenes hid most of the wedges.

Related: [[animal-movement]], [[crafting-and-structures]], [[game-direction]]
