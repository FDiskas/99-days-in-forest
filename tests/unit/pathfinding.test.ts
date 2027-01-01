import { describe, expect, test } from "bun:test";
import { Barriers } from "../../src/domain/barriers";
import { BEHAVIOR, spawnEnemy } from "../../src/domain/enemies";
import {
  angleTo,
  distance,
  polar,
  radius,
  towards,
} from "../../src/domain/math";
import { createState, fireRadius } from "../../src/domain/rules";
import { crosses } from "../../src/domain/segments";
import { Simulation } from "../../src/domain/simulation";
import { FENCE_LENGTH, fenceLine } from "../../src/domain/structures";
import type {
  EnemyKind,
  Obstacle,
  State,
  Structure,
  Vec2,
} from "../../src/domain/types";
const TICK = 1 / 60;
type Chase = {
  seed: number;
  kind: EnemyKind;
  start: Vec2;
  goal: Vec2;
  setup?: Partial<State>;
};
/** One enemy and one player who stands still. */
function chase({ seed, kind, start, goal, setup }: Chase) {
  const state = createState(seed);
  Object.assign(state, { nextHuntAt: Infinity, ...setup });
  const sim = new Simulation(seed, state);
  state.enemies = [];
  state.player.position = { ...goal };
  const enemy = spawnEnemy(state, {
    kind,
    level: 1,
    position: start,
    mode: "track",
  });
  const secondsToReach = (place: Vec2, reach: number, check = () => {}) => {
    for (let t = 0; t < 40; t += TICK) {
      if (distance(enemy.position, place) <= reach) return t;
      state.player.hp = 100;
      sim.step(TICK);
      check();
    }
    return Infinity;
  };
  return { sim, state, enemy, secondsToReach };
}
/** A ring of fences around a place. The fence with the number of the gap is missing. */
function ringWithGap(centre: Vec2, size: number, gap: number): Structure[] {
  const width = FENCE_LENGTH / (2 * Math.tan(Math.PI / size));
  return Array.from({ length: size }, (_, i) => {
    const yaw = (i * Math.PI * 2) / size;
    const { x, z } = polar(width, yaw);
    return {
      id: "B" + i,
      kind: "fence" as const,
      position: { x: centre.x + x, z: centre.z + z },
      yaw,
    };
  }).filter((_, i) => i !== gap);
}
describe("an enemy finds its way", () => {
  const { landmarks } = new Simulation(42).world;
  test.each(
    landmarks.flatMap((landmark) =>
      (["wolf", "bear", "human"] as const).map(
        (kind) => [kind, landmark.kind, landmark] as const,
      ),
    ),
  )("a %s walks around the %s", (kind, _, { position, yaw }) => {
    const goal = towards(position, yaw, 5);
    const start = towards(position, yaw + Math.PI, 7);
    const { enemy, secondsToReach } = chase({ seed: 42, kind, start, goal });
    enemy.mode = "attack";
    expect(secondsToReach(goal, BEHAVIOR[kind].reach + 0.3)).toBeLessThan(8);
  });
  test.each([
    [47, "bear", { x: -214, z: 147.5 }, { x: -223, z: 153.7 }],
    [46, "wolf", { x: 153.7, z: 32.6 }, { x: 146.5, z: 40.8 }],
  ] as const)(
    "out of a corner of a landmark in forest %i",
    (seed, kind, start, goal) => {
      const { enemy, secondsToReach } = chase({ seed, kind, start, goal });
      enemy.mode = "attack";
      expect(secondsToReach(goal, BEHAVIOR[kind].reach + 0.3)).toBeLessThan(8);
    },
  );
  test.each([0, 3, 6, 9, 12])(
    "through gap %i of a ring between the trees, never through a fence",
    (gap) => {
      const goal = { x: 92.7, z: -19.4 };
      const structures = ringWithGap(goal, 14, gap);
      const { enemy, secondsToReach } = chase({
        seed: 47,
        kind: "wolf",
        start: { x: 126, z: 10.8 },
        goal,
        setup: { structures },
      });
      const lines = structures.map(fenceLine);
      let last = enemy.position;
      let broken = 0;
      const time = secondsToReach(goal, BEHAVIOR.wolf.reach + 0.3, () => {
        const step = { a: last, b: enemy.position };
        if (lines.some((line) => crosses(step, line))) broken++;
        last = enemy.position;
      });
      expect(broken).toBe(0);
      expect(time).toBeLessThan(25);
    },
  );
  test("a wolf runs around the firelight and not through it", () => {
    const goal = polar(26, 1);
    const fuel = 200;
    const { state, enemy, secondsToReach } = chase({
      seed: 42,
      kind: "wolf",
      start: polar(40, 1 + Math.PI),
      goal,
      setup: { fuel },
    });
    let closest = Infinity;
    const time = secondsToReach(goal, BEHAVIOR.wolf.reach + 0.3, () => {
      const gap = radius(enemy.position) - fireRadius(state.fuel);
      closest = Math.min(closest, gap);
    });
    expect(time).toBeLessThan(22);
    expect(closest).toBeGreaterThan(0);
  });
});
describe("the way around solid things", () => {
  const START: Vec2 = { x: 0, z: 0 };
  const GOAL: Vec2 = { x: 0, z: 20 };
  const around = (...rounds: Obstacle[]) => ({
    key: "",
    near: (point: Vec2, range: number) =>
      rounds.filter(
        ({ position, radius: size }) =>
          distance(position, point) < range + size,
      ),
  });
  const stone = (x: number, z: number, size = 1): Obstacle => ({
    position: { x, z },
    radius: size,
  });
  test("is straight when nothing stands there", () => {
    const aside = around(stone(5, 10));
    expect(new Barriers().detour(START, GOAL, aside)).toBe(GOAL);
  });
  test("takes the shorter side", () => {
    const next = new Barriers().detour(START, GOAL, around(stone(2, 8, 4)));
    expect(next.x).toBeLessThan(0);
  });
  test("leads through a gap that is only a little wider than a body", () => {
    const left = Array.from({ length: 20 }, (_, i) => stone(-1.35 - i, 10));
    const right = Array.from({ length: 20 }, (_, i) => stone(1.15 + i, 10));
    const next = new Barriers().detour(START, GOAL, around(...left, ...right));
    expect(Math.abs(angleTo(START, next))).toBeLessThan(0.3);
  });
  test("goes straight to a goal that nobody can reach", () => {
    const closed = Array.from({ length: 24 }, (_, i) => {
      const { x, z } = polar(5, (i * Math.PI) / 12);
      return stone(x + GOAL.x, z + GOAL.z);
    });
    expect(new Barriers().detour(START, GOAL, around(...closed))).toBe(GOAL);
  });
  test("is new after a tree falls", () => {
    const barriers = new Barriers();
    const walker = {};
    const blocked = { ...around(stone(0, 8, 3)), walker };
    const open = { ...around(stone(0, 8, 0.1)), walker };
    const before = barriers.detour(START, GOAL, blocked);
    barriers.forgetWays();
    const after = barriers.detour(START, GOAL, open);
    expect(Math.abs(before.x)).toBeGreaterThan(Math.abs(after.x));
  });
  test("does not change while the enemy has just chosen it", () => {
    const barriers = new Barriers();
    const surroundings = { ...around(stone(0, 8, 3)), walker: {} };
    const first = barriers.detour(START, GOAL, surroundings);
    const nudged = { x: -Math.sign(first.x) * 0.3, z: 0 };
    expect(barriers.detour(nudged, GOAL, surroundings)).toBe(first);
  });
});
