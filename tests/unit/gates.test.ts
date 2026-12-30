import { describe, expect, test } from "bun:test";
import { CONFIG } from "../../src/config";
import { spawnEnemy } from "../../src/domain/enemies";
import { isFenceBetween, isGateOpen, openGates } from "../../src/domain/gates";
import { angleDelta, distance, polar } from "../../src/domain/math";
import { siteFor } from "../../src/domain/placement";
import { createPlayer, createState } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import { FENCE_LENGTH, fenceLine } from "../../src/domain/structures";
import type { EnemyKind, Structure, Vec2 } from "../../src/domain/types";
const TICK = 1 / 60;
const PLACE: Vec2 = { x: 100, z: 100 };
const REACH = CONFIG.structures.gateOpenDistance;
const RING_SIZE = 14;
const RING_RADIUS = FENCE_LENGTH / (2 * Math.tan(Math.PI / RING_SIZE));
/** A closed ring around the place. Its first segment, in the north, is a gate. */
const ring = (): Structure[] =>
  Array.from({ length: RING_SIZE }, (_, i) => {
    const angle = (i * Math.PI * 2) / RING_SIZE;
    const { x, z } = polar(RING_RADIUS, angle);
    return {
      id: "B" + i,
      kind: i ? "fence" : "gate",
      position: { x: PLACE.x + x, z: PLACE.z + z },
      yaw: angle,
    };
  });
const north = (metres: number): Vec2 => ({ x: PLACE.x, z: PLACE.z + metres });
function camp(player: Vec2) {
  const state = createState(42);
  Object.assign(state, {
    nextHuntAt: Infinity,
    enemies: [],
    structures: ring(),
  });
  state.player.position = player;
  state.player.hp = 1e6;
  const sim = new Simulation(42, state);
  sim.world.trees.length = 0;
  for (const tree of sim.trees.near(PLACE, 100)) state.treeHp[tree.id] = 0;
  const gate = state.structures[0]!;
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += TICK) sim.step(TICK);
  };
  return { sim, state, gate, run };
}
const attacker = (kind: EnemyKind, position: Vec2) =>
  ({ kind, level: 1, position, mode: "attack" }) as const;
describe("a gate", () => {
  test("opens from both sides up to its distance and closes behind the player", () => {
    const { state, gate } = camp(PLACE);
    const at = (gap: number) => {
      state.player.position = north(RING_RADIUS + gap);
      return isGateOpen(gate, state);
    };
    expect(at(REACH - 0.01)).toBe(true);
    expect(at(-REACH + 0.01)).toBe(true);
    expect(at(REACH + 0.01)).toBe(false);
    expect(at(-REACH - 0.01)).toBe(false);
  });
  test("opens for a friend, but not for a fallen player or one on a tower", () => {
    const { state } = camp(PLACE);
    const friend = createPlayer("P2", "Friend");
    friend.position = north(RING_RADIUS);
    state.companions.push(friend);
    expect(openGates(state)).toHaveLength(1);
    friend.condition = "down";
    expect(openGates(state)).toHaveLength(0);
    friend.condition = "up";
    friend.altitude = 4;
    expect(openGates(state)).toHaveLength(0);
  });
  test.each(["wolf", "bear", "human"] as const)(
    "stays closed for a %s",
    (kind) => {
      const { state, run } = camp(PLACE);
      const enemy = spawnEnemy(state, attacker(kind, north(12)));
      run(20);
      expect(distance(enemy.position, PLACE)).toBeGreaterThan(
        RING_RADIUS - 0.1,
      );
      expect(state.player.hp).toBe(1e6);
    },
  );
  test("lets an enemy through while a player keeps it open", () => {
    const { state, run } = camp(north(RING_RADIUS - 2.2));
    spawnEnemy(state, attacker("wolf", north(14)));
    run(8);
    expect(state.player.hp).toBeLessThan(1e6);
  });
  test("stops blows and sight only while it is closed", () => {
    const { state } = camp(PLACE);
    const [inside, outside] = [north(5), north(9)];
    expect(isFenceBetween(state, inside, outside)).toBe(true);
    state.player.position = inside;
    expect(isFenceBetween(state, inside, outside)).toBe(false);
  });
  test("creaks once when it opens and once when it closes", () => {
    const { sim, state, gate, run } = camp(PLACE);
    const creaks = () =>
      sim.takeCues().filter((cue) => cue.kind === "work").length;
    run(0.1);
    expect(creaks()).toBe(0);
    state.player.position = north(RING_RADIUS);
    run(0.5);
    expect(creaks()).toBe(1);
    state.player.position = PLACE;
    run(0.5);
    expect(creaks()).toBe(1);
    expect(isGateOpen(gate, state)).toBe(false);
  });
});
test("a gate fits exactly into the hole of a dismantled fence", () => {
  const [hole, ...rest] = ring();
  const builder = {
    position: north(RING_RADIUS - 2.1),
    yaw: 0.25,
  };
  const site = siteFor(builder, "gate", rest);
  expect(distance(site.position, hole!.position)).toBeLessThan(0.02);
  // The front may look inwards or outwards. The line is the same.
  expect(Math.abs(Math.sin(angleDelta(site.yaw, hole!.yaw)))).toBeLessThan(
    0.02,
  );
  const own = fenceLine(site),
    old = fenceLine(hole!);
  const ends = [own.a, own.b].map((end) =>
    Math.min(distance(end, old.a), distance(end, old.b)),
  );
  expect(Math.max(...ends)).toBeLessThan(0.05);
});
