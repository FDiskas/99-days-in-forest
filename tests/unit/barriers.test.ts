import { describe, expect, test } from "bun:test";
import { Barriers } from "../../src/domain/barriers";
import { isOnTop } from "../../src/domain/climbing";
import { BEHAVIOR, canSee, spawnEnemy } from "../../src/domain/enemies";
import { angleTo, distance, polar, radius } from "../../src/domain/math";
import { createState } from "../../src/domain/rules";
import { crosses } from "../../src/domain/segments";
import { Simulation } from "../../src/domain/simulation";
import {
  FENCE_LENGTH,
  fenceLine,
  TOWER_HEIGHT,
} from "../../src/domain/structures";
import type { EnemyKind, Structure, Vec2 } from "../../src/domain/types";
const TICK = 1 / 60;
/** Far enough from the camp, so that its table is not in the way. */
const PLACE: Vec2 = { x: 100, z: 100 };
const fence = (id: string, position: Vec2, yaw: number): Structure => ({
  id,
  kind: "fence",
  position,
  yaw,
});
/** Fences next to each other along the x axis. The player stands south of them. */
const wall = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    fence(
      "B" + i,
      { x: PLACE.x + (i - (count - 1) / 2) * FENCE_LENGTH, z: PLACE.z + 1.2 },
      0,
    ),
  );
const RING_SIZE = 14;
const ring = () => {
  const width = FENCE_LENGTH / (2 * Math.tan(Math.PI / RING_SIZE));
  return Array.from({ length: RING_SIZE }, (_, i) => {
    const angle = (i * Math.PI * 2) / RING_SIZE;
    const { x, z } = polar(width, angle);
    return fence("B" + i, { x: PLACE.x + x, z: PLACE.z + z }, angle);
  });
};
const TOWER: Structure = { id: "B1", kind: "tower", position: PLACE, yaw: 0 };
function scene(structures: Structure[], kind: EnemyKind, position: Vec2) {
  const state = createState(42);
  Object.assign(state, { nextHuntAt: Infinity, enemies: [], structures });
  state.player.position = { ...PLACE };
  state.player.hp = 1e6;
  const sim = new Simulation(42, state);
  // No trees: only the structures decide about the way.
  sim.world.trees.length = 0;
  for (const tree of sim.trees.near(PLACE, 100)) state.treeHp[tree.id] = 0;
  const enemy = spawnEnemy(state, {
    kind,
    level: 1,
    position,
    mode: "attack",
  });
  const run = (seconds: number, check = () => {}) => {
    for (let t = 0; t < seconds; t += TICK) {
      sim.step(TICK);
      check();
    }
  };
  return { sim, state, enemy, run };
}
const north = (metres: number) => ({ x: PLACE.x + 0.2, z: PLACE.z + metres });
describe("fences", () => {
  test.each(["wolf", "bear", "human"] as const)(
    "a %s walks around a wall and never through it",
    (kind) => {
      const { state, enemy, run } = scene(wall(5), kind, north(6));
      const lines = state.structures.map(fenceLine);
      let last = enemy.position;
      run(12, () => {
        const step = { a: last, b: enemy.position };
        expect(lines.some((line) => crosses(step, line))).toBe(false);
        last = enemy.position;
      });
      expect(state.player.hp).toBeLessThan(1e6);
    },
  );
  test.each(["wolf", "bear", "human"] as const)(
    "a closed ring keeps a %s out",
    (kind) => {
      const { state, enemy, run } = scene(ring(), kind, north(14));
      run(20);
      expect(distance(enemy.position, PLACE)).toBeGreaterThan(6.5);
      expect(state.player.hp).toBe(1e6);
    },
  );
  test("a pack cannot push one of its wolves through a ring", () => {
    const { state, run } = scene(ring(), "wolf", north(14));
    for (let i = 0; i < 6; i++)
      spawnEnemy(state, {
        kind: "wolf",
        level: 1,
        position: { x: PLACE.x + i, z: PLACE.z + 12 },
        mode: "attack",
      });
    run(20);
    const gaps = state.enemies.map((e) => distance(e.position, PLACE));
    expect(Math.min(...gaps)).toBeGreaterThan(6.5);
  });
  test("a fence hides the player and stops blows from both sides", () => {
    const { sim, state, enemy } = scene(wall(3), "human", north(2));
    enemy.mode = "roam";
    enemy.heading = angleTo(enemy.position, PLACE);
    state.player.yaw = 0;
    expect(canSee(enemy, state, sim.trees)).toBe(false);
    expect(sim.target()?.kind).toBe("structure");
    const { hp } = enemy;
    expect(sim.attack({ kind: "enemy", enemy })).toBe(false);
    expect(enemy.hp).toBe(hp);
    state.structures = [];
    expect(canSee(enemy, state, sim.trees)).toBe(true);
    expect(sim.target()?.kind).toBe("enemy");
  });
  test("a way without walls stays straight", () => {
    const barriers = new Barriers();
    barriers.sync({ structures: wall(2), tableLogs: 0 });
    const goal = north(-30);
    expect(barriers.detour(PLACE, goal)).toBe(goal);
  });
});
describe("a player on a tower", () => {
  const onTop = (kind: EnemyKind) => {
    const game = scene([TOWER], kind, north(9));
    game.sim.move({ ...PLACE, altitude: TOWER_HEIGHT });
    return game;
  };
  test.each(["wolf", "alpha", "bear"] as const)(
    "is out of reach for a %s, which waits below",
    (kind) => {
      const { state, enemy, run } = onTop(kind);
      run(15);
      expect(state.player.hp).toBe(1e6);
      expect(enemy.altitude).toBe(0);
      expect(distance(enemy.position, PLACE)).toBeLessThan(8);
    },
  );
  test("is attacked by a wild human who climbs the ladder", () => {
    const { state, enemy, run } = onTop("human");
    let highest = 0;
    run(12, () => (highest = Math.max(highest, enemy.altitude)));
    expect(highest).toBe(TOWER_HEIGHT);
    expect(isOnTop(enemy)).toBe(true);
    expect(state.player.hp).toBeLessThan(1e6);
  });
  test("can strike the human at the top of the ladder, not at its foot", () => {
    const { sim, state, enemy } = onTop("human");
    enemy.position = { x: PLACE.x, z: PLACE.z + 2 };
    state.player.yaw = 0;
    expect(sim.target()).toBeNull();
    enemy.altitude = TOWER_HEIGHT - 1;
    expect(sim.target()).toEqual({ kind: "enemy", enemy });
  });
  test("is followed down again", () => {
    const { sim, enemy, run } = onTop("human");
    run(8);
    sim.move(north(-12));
    run(8);
    expect(enemy.altitude).toBe(0);
    expect(distance(enemy.position, sim.state.player.position)).toBeLessThan(
      BEHAVIOR.human.reach + 1,
    );
  });
});
test("raiders reach the fire around the table and the saw", () => {
  const { state, enemy, run } = scene([], "human", { x: 13, z: -10.5 });
  Object.assign(state, { tableLogs: 99 });
  state.player.position = { x: -300, z: -300 };
  Object.assign(enemy, { raid: true, mode: "raid" });
  run(12);
  expect(radius(enemy.position)).toBeLessThan(4);
});
