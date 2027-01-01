---
name: crafting-and-structures
description: Decided rules of the crafting table, saw, shared planks, fences, gates, torches and towers
keywords: [crate, drop, crafting, table, blueprint, saw, grinder, planks, fence, gate, torch, tower, build, dismantle, kits]
source: project owner, requests and answers of 2026-12-30 and 2026-12-31
updated: 2026-12-31
---

### Rule / Fact
Decided by the owner:
- A transparent blueprint of the table stands next to the fire. 15 logs build it. The saw cuts 1 log into 2 planks.
- Costs: high fence 12 planks, torch 2 planks and 1 coal, tower 24 planks. The tower is higher than the fence.
- Planks go to one shared stock at the table, not into bags.
- Nobody breaks a fence.
- Animals cannot reach a player on a tower. Wild humans climb the ladder and fight on top.
- A gate is a fence segment that opens for players only and closes by itself. Enemies cannot open it, but they can run through while it is open.
- G with slot 4 in the hand puts the kit on the ground as a wooden crate.
- A torch gives permanent light only. It does not stop enemies.

Implementation choices, not answers of the owner:
- The 15 logs build the table and the saw together.
- A gate costs 16 planks and opens at 2.6 m. A fence or gate snaps exactly into the hole of a dismantled one.
- A crafted thing is a kit of one player. Slot 4 builds it, R or the wheel picks the next kit. While slot 4 is in the hand, `src/kit-ui.ts` shows all kits in place of the bag (the owner asked for a choice like in the bag).
- One press of G drops one kit. E takes a crate, anyone can take it, and it needs no place in the bag. Crates do not block bodies.
- X takes any structure down and returns the whole kit.

### Why
- Offered and not chosen: planks in the bag or on the ground, fences that humans and bears break, a tower that falls or is fully safe, a torch as a safe zone or held in the hand, a gate that wild humans open, an open gate that still stops enemies.
- Without X, unbreakable fences could lock a player in or out for the rest of the game.

### How to apply
- Nobody breaks a fence. Only throwers reach players behind a closed ring, see [[living-forest]]. Do not add fence damage without asking.
- A gate has no saved state: `isGateOpen` in `src/domain/gates.ts` derives it from the player positions. Keep it so, then saves and network messages need no change.
- Enemies walk around fences with the distance field in `src/domain/barriers.ts`, see [[enemy-pathfinding]]. New blocking structures must be added there and in `src/physics.ts`.
- Format only own files with prettier. `bun run format` also rewrites the vendored `src/vendor/ez-tree`.

Related: [[game-direction]], [[multiplayer-and-webgpu]]
