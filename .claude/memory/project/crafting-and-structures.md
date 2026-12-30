---
name: crafting-and-structures
description: Decided rules of the crafting table, saw, shared planks, fences, torches and towers
keywords: [crafting, table, blueprint, saw, grinder, planks, fence, torch, tower, build, dismantle, kits]
source: project owner, request and answers of 2026-12-30
updated: 2026-12-30
---

### Rule / Fact
Decided by the owner:
- A transparent blueprint of the table stands next to the fire. 15 logs build it. The saw cuts 1 log into 2 planks.
- Costs: high fence 12 planks, torch 2 planks and 1 coal, tower 24 planks. The tower is higher than the fence.
- Planks go to one shared stock at the table, not into bags.
- Nobody breaks a fence.
- Animals cannot reach a player on a tower. Wild humans climb the ladder and fight on top.
- A torch gives permanent light only. It does not stop enemies.

Implementation choices, not answers of the owner:
- The 15 logs build the table and the saw together.
- A crafted thing is a kit of one player. Slot 4 builds it, R picks the next kit.
- X takes any structure down and returns the whole kit.

### Why
- Offered and not chosen: planks in the bag or on the ground, fences that humans and bears break, a tower that falls or is fully safe, a torch as a safe zone or held in the hand.
- Without X, unbreakable fences could lock a player in or out for the rest of the game.

### How to apply
- A closed ring makes the camp fully safe. The owner accepted this. Do not add fence damage without asking.
- Enemies walk around fences with the distance field in `src/domain/barriers.ts`. New blocking structures must be added there and in `src/physics.ts`.
- Format only own files with prettier. `bun run format` also rewrites the vendored `src/vendor/ez-tree`.

Related: [[game-direction]], [[multiplayer-and-webgpu]]
