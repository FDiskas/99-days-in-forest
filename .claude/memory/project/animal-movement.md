---
name: animal-movement
description: Animals only move the way they face; why the drawn heading bypasses the animal library
keywords: [wolf, bear, sideways, heading, turn, steering, crab, procedural-animals]
source: project owner, request of 2026-12-31
updated: 2026-12-31
---

### Rule / Fact
Predators must not walk sideways. In the rules they turn at `turnSpeed` and move only along their heading (`run` in `src/domain/enemies.ts`). Wild humans may still step sideways.

### Why
- The turn controller of procedural-animals overshoots by more than 90 degrees at quick turns. The rules were right, but the drawn wolf still ran sideways in 32 % of its frames.

### How to apply
- `AnimalActor.face` writes the smoothed heading and the turn rate into the motion engine of the library in each frame. Check it after each update of the library.
- A unit test of the rules is not enough. `tests/e2e/camp.spec.ts` measures the drawn body.

Related: [[game-direction]]
