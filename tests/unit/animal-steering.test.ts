import { describe, expect, test } from "bun:test";
import { DAYLIGHT_SECONDS } from "../../src/domain/constants";
import { spawnEnemy } from "../../src/domain/enemies";
import { angleDelta, angleTo, distance } from "../../src/domain/math";
import { createState } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import type { Enemy, EnemyKind, State, Vec2 } from "../../src/domain/types";
const TICK = 1 / 60;
/** Bodies push each other a little. Slower movement than this is not walking. */
const WALKING_SPEED = 0.8;
const SIDEWAYS = Math.PI / 4;
function arena(changes: Partial<State> = {}) {
  const state = createState(42);
  Object.assign(state, { nextHuntAt: Infinity, enemies: [] }, changes);
  state.player.position = { x: 60, z: 60 };
  state.player.hp = 1e6;
  return new Simulation(42, state);
}
const spawn = (sim: Simulation, kind: EnemyKind, position: Vec2) =>
  spawnEnemy(sim.state, { kind, level: 1, position, mode: "track" });
/** Share of the walking time in which the animals move across their own body. */
function sidewaysShare(sim: Simulation, animals: Enemy[], seconds: number) {
  let walking = 0,
    sideways = 0;
  for (let t = 0; t < seconds; t += TICK) {
    const before = animals.map(({ position }) => position);
    sim.step(TICK);
    animals.forEach(({ position, heading }, i) => {
      if (distance(before[i]!, position) / TICK < WALKING_SPEED) return;
      walking++;
      const course = angleTo(before[i]!, position);
      if (Math.abs(angleDelta(course, heading)) > SIDEWAYS) sideways++;
    });
  }
  expect(walking).toBeGreaterThan(60);
  return sideways / walking;
}
describe("animals walk forwards", () => {
  test.each(["wolf", "alpha", "bear"] as const)(
    "a %s that attacks and circles",
    (kind) => {
      const sim = arena();
      const animal = spawn(sim, kind, { x: 60, z: 75 });
      expect(sidewaysShare(sim, [animal], 20)).toBeLessThan(0.02);
      expect(sim.state.player.hp).toBeLessThan(1e6);
    },
  );
  test("a pack that waits for its turn", () => {
    const sim = arena();
    const pack = [0, 1, 2, 3, 4].map((i) =>
      spawn(sim, "wolf", { x: 56 + i * 2, z: 74 }),
    );
    expect(sidewaysShare(sim, pack, 20)).toBeLessThan(0.05);
  });
  test("a wolf that prowls around the firelight at night", () => {
    const sim = arena({ elapsed: DAYLIGHT_SECONDS + 1, fuel: 400 });
    sim.state.player.position = { x: 0, z: 5 };
    const wolf = spawn(sim, "wolf", { x: 0, z: 26 });
    expect(sidewaysShare(sim, [wolf], 40)).toBeLessThan(0.02);
  });
});
