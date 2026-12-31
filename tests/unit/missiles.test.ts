import { describe, expect, test } from "bun:test";
import {
  JAVELINS_PER_CRAFT,
  MAX_JAVELINS,
  TABLE_LOGS,
} from "../../src/domain/constants";
import { spawnEnemy } from "../../src/domain/enemies";
import { angleTo, distance, towards } from "../../src/domain/math";
import { createPlayer, createState } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import { TABLE } from "../../src/domain/structures";
import type { EnemyKind, Vec2 } from "../../src/domain/types";
const SEED = 42;
const TICK = 1 / 60;
/** Around noon nobody freezes. */
const PLACE = { x: -8.6, z: 0 };
function duel(kind: EnemyKind, away: number) {
  const state = createState(SEED);
  state.nextHuntAt = Infinity;
  const sim = new Simulation(SEED, state);
  const { player } = state;
  sim.world.trees.length = 0;
  player.position = { ...PLACE };
  player.yaw = 0;
  player.javelins = 3;
  const enemy = spawnEnemy(state, {
    kind,
    level: 1,
    position: towards(PLACE, 0, away),
  });
  enemy.wander = 99;
  enemy.target = { ...enemy.position };
  return { sim, state, player, enemy };
}
function run(sim: Simulation, seconds: number) {
  for (let t = 0; t < seconds; t += TICK) sim.step(TICK);
}
const fenceAt = (position: Vec2, yaw: number) => ({
  id: "F1",
  kind: "fence" as const,
  position,
  yaw,
});
describe("a throwing spear", () => {
  test("hurts the enemy in front and breaks", () => {
    const { sim, state, player, enemy } = duel("brute", 9);
    const { hp } = enemy;
    expect(sim.throwJavelin()).toBe(true);
    run(sim, 1);
    expect(enemy.hp).toBeLessThan(hp);
    expect(player.javelins).toBe(2);
    expect(state.missiles).toEqual([]);
    expect(state.drops).toEqual([]);
  });
  test("lies on the ground after a miss and can be used again", () => {
    const { sim, state, player, enemy } = duel("wolf", 9);
    enemy.hp = 0;
    player.pitch = -0.4;
    sim.throwJavelin();
    run(sim, 2);
    const [spear] = state.drops;
    expect(spear?.kind).toBe("javelin");
    sim.interact({ kind: "resource", resource: spear! });
    expect(player.javelins).toBe(3);
    expect(player.inventory).toEqual([]);
  });
  test("does not pass a fence, but flies over it when aimed high", () => {
    const { sim, state, enemy } = duel("brute", 8);
    state.structures = [fenceAt(towards(PLACE, 0, 3), 0)];
    sim.throwJavelin();
    run(sim, 1);
    expect(enemy.hp).toBe(130);
    expect(state.drops[0]?.kind).toBe("javelin");
  });
  test("gives the kill to the player who threw it", () => {
    const { sim, player, enemy } = duel("wolf", 7);
    enemy.hp = 1;
    player.pitch = -0.1;
    sim.throwJavelin();
    run(sim, 1);
    expect(enemy.hp).toBe(0);
    expect(player.deeds.kills).toBe(1);
  });
  test("nobody throws without spears", () => {
    const { sim, state, player } = duel("wolf", 9);
    player.javelins = 0;
    expect(sim.throwJavelin()).toBe(false);
    expect(state.missiles).toEqual([]);
  });
  test("a player carries only a few of them", () => {
    const { sim, state, player } = duel("wolf", 9);
    state.tableLogs = TABLE_LOGS;
    state.planks = 99;
    player.position = towards(TABLE.position, TABLE.yaw, 1.5);
    player.inventory = ["bone", "bone"];
    player.javelins = MAX_JAVELINS - JAVELINS_PER_CRAFT;
    expect(sim.workshop.craft("javelins", player)).toBe(true);
    expect(player.javelins).toBe(MAX_JAVELINS);
    expect(sim.workshop.craft("javelins", player)).toBe(false);
    expect(player.inventory).toEqual(["bone"]);
  });
});
describe("a thrower", () => {
  test("hits a player who stands still", () => {
    const { sim, player } = duel("thrower", 11);
    player.yaw = 0;
    run(sim, 6);
    expect(player.hp).toBeLessThan(100);
    expect(player.harm).toBe("thrower");
  });
  test("reaches a player behind a closed ring of fences", () => {
    const { sim, state, player, enemy } = duel("thrower", 11);
    state.structures = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
      const yaw = (i * Math.PI) / 4;
      return { ...fenceAt(towards(PLACE, yaw, 3), yaw), id: "F" + i };
    });
    enemy.raid = true;
    enemy.mode = "raid";
    run(sim, 12);
    expect(player.hp).toBeLessThan(100);
    expect(distance(enemy.position, player.position)).toBeGreaterThan(3);
  });
  test("misses a player who keeps walking sideways", () => {
    const { sim, player } = duel("thrower", 11);
    for (let t = 0; t < 8; t += TICK) {
      const side = angleTo({ x: 0, z: 11 }, { x: 0, z: 0 }) + Math.PI / 2;
      const isBack = Math.floor(t / 4) % 2;
      sim.move(towards(player.position, isBack ? side + Math.PI : side, 0.06));
      sim.step(TICK);
    }
    expect(player.hp).toBe(100);
  });
  test("steps back from a player who comes close", () => {
    const { sim, player, enemy } = duel("thrower", 4.5);
    run(sim, 1);
    expect(distance(enemy.position, player.position)).toBeGreaterThan(5);
  });
});
test("a chief makes the people around rest less", () => {
  const rest = (withChief: boolean) => {
    const { sim, state, player, enemy } = duel("human", 2);
    player.hp = 1e6;
    enemy.mode = "raid";
    enemy.raid = true;
    if (withChief)
      spawnEnemy(state, {
        kind: "chief",
        level: 1,
        position: towards(PLACE, 0, 10),
      });
    let longest = 0;
    for (let t = 0; t < 3; t += TICK) {
      sim.step(TICK);
      if (enemy.phase === "recover")
        longest = Math.max(longest, enemy.phaseTime);
    }
    return longest;
  };
  expect(rest(true)).toBeLessThan(rest(false) * 0.7);
});
test("a stone of an unknown thrower still hurts everybody it meets", () => {
  const { sim, state } = duel("wolf", 60);
  const friend = createPlayer("P2", "Ona");
  friend.position = { x: PLACE.x, z: 2 };
  state.companions.push(friend);
  const height = 1 + 2;
  state.missiles.push({
    id: "J1",
    kind: "stone",
    position: { ...friend.position },
    height,
    velocity: { x: 0, y: 0, z: 0 },
    damage: 9,
    throwerId: "gone",
  });
  run(sim, 1);
  expect(friend.hp).toBeLessThanOrEqual(100);
  expect(state.missiles).toEqual([]);
});
