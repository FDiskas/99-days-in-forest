import { expect, test } from "bun:test";
import {
  DAYLIGHT_SECONDS,
  DAY_SECONDS,
  MAX_STAMINA,
  PLAYER_SPEED,
  RUN_SPEED,
  SPRINT_RECOVERY_STAMINA,
} from "../../src/domain/constants";
import { CONFIG } from "../../src/config";
import { BEHAVIOR, spawnEnemy } from "../../src/domain/enemies";
import { distance, radius } from "../../src/domain/math";
import { createState, enemyStats, fireRadius } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import { packSize, raidSize } from "../../src/domain/spawns";
import type { EnemyKind, Level } from "../../src/domain/types";
import { fight } from "./fighter";
const TICK = 1 / 60;
/** Open ground north of camp: no trees stand within 11 metres of the fire. */
function arena(day = 1) {
  const state = createState(42);
  state.elapsed = (day - 1) * DAY_SECONDS + 10;
  state.nextHuntAt = Infinity;
  state.warnDay = state.leftoverDay = day;
  state.player.position = { x: 0, z: 4 };
  return new Simulation(42, state);
}
function facingWolf(sim: Simulation) {
  const wolf = spawnEnemy(sim.state, {
    kind: "wolf",
    level: 1,
    position: { x: 0, z: 5.6 },
    mode: "track",
  });
  sim.step(TICK);
  return wolf;
}
const run = (sim: Simulation, seconds: number) => {
  for (let t = 0; t < seconds; t += TICK) sim.step(TICK);
};
test("a bite is announced before it hurts", () => {
  const sim = arena();
  const wolf = facingWolf(sim);
  expect(wolf.phase).toBe("windup");
  expect(sim.state.player.hp).toBe(100);
  run(sim, BEHAVIOR.wolf.windupSeconds + TICK);
  expect(sim.state.player.hp).toBe(100 - enemyStats(wolf, 1).damage);
  expect(sim.takeCues().map((cue) => cue.kind)).toEqual([
    "charge",
    "windup",
    "playerHurt",
  ]);
});
test("attackers stay in front of the player instead of inside", () => {
  const sim = arena();
  const wolf = facingWolf(sim);
  sim.state.player.position = { ...wolf.position };
  sim.step(TICK);
  expect(
    distance(wolf.position, sim.state.player.position),
  ).toBeGreaterThanOrEqual(BEHAVIOR.wolf.standoff - 1e-6);
});
test("an axe reaches every kind of attacker at its standoff distance", () => {
  for (const kind of ["wolf", "alpha", "bear", "human"] as EnemyKind[]) {
    const sim = arena();
    const { x, z } = sim.state.player.position;
    sim.state.player.yaw = 0;
    const enemy = spawnEnemy(sim.state, {
      kind,
      level: 1,
      position: { x, z: z + BEHAVIOR[kind].standoff },
    });
    expect(sim.target()).toEqual({ kind: "enemy", enemy });
  }
});
test("stepping out of reach during the wind-up avoids the bite", () => {
  const sim = arena();
  facingWolf(sim);
  sim.state.player.position = { x: 0, z: 0.5 };
  run(sim, BEHAVIOR.wolf.windupSeconds + TICK);
  expect(sim.state.player.hp).toBe(100);
  expect(sim.takeCues().at(-1)?.kind).toBe("miss");
});
test("a blow interrupts a wolf once, then its guard holds", () => {
  const sim = arena();
  const wolf = facingWolf(sim);
  sim.hitEnemy(wolf, 1);
  expect(wolf.phase).toBe("stagger");
  wolf.phase = "windup";
  sim.hitEnemy(wolf, 1);
  expect(wolf.phase).toBe("windup");
});
test("a bear cannot be interrupted", () => {
  const sim = arena();
  const bear = spawnEnemy(sim.state, {
    kind: "bear",
    level: 1,
    position: { x: 0, z: 6 },
  });
  bear.phase = "windup";
  sim.hitEnemy(bear, 1);
  expect(bear.phase).toBe("windup");
});
test("death ends the game", () => {
  const sim = arena();
  sim.state.player.hp = 1;
  facingWolf(sim);
  run(sim, 1);
  expect(sim.state.dead).toBe(true);
});
test("wolves outrun a sprinting player, wild people do not", () => {
  expect(BEHAVIOR.wolf.chargeSpeed).toBeGreaterThan(RUN_SPEED);
  expect(BEHAVIOR.human.chargeSpeed).toBeLessThan(RUN_SPEED);
  expect(BEHAVIOR.human.chargeSpeed).toBeGreaterThan(PLAYER_SPEED);
});
test("exhaustion blocks sprinting until stamina recovers", () => {
  const sim = arena();
  const { player } = sim.state;
  expect(sim.paceMovement(true, TICK)).toBe(RUN_SPEED);
  sim.paceMovement(true, MAX_STAMINA);
  expect(player.exhausted).toBe(true);
  expect(sim.paceMovement(true, TICK)).toBe(PLAYER_SPEED);
  player.stamina = SPRINT_RECOVERY_STAMINA;
  sim.paceMovement(false, TICK);
  expect(sim.paceMovement(true, TICK)).toBe(RUN_SPEED);
});
test("at night predators prowl outside the firelight and never bite inside", () => {
  const sim = arena();
  const { state } = sim;
  state.elapsed = DAYLIGHT_SECONDS + 1;
  state.fuel = 200;
  const wolf = spawnEnemy(state, {
    kind: "wolf",
    level: 1,
    position: { x: 0, z: fireRadius(200) + 8 },
  });
  run(sim, 10);
  let nearest = Infinity;
  for (let t = 0; t < 50; t += TICK) {
    sim.step(TICK);
    const gap = radius(wolf.position) - fireRadius(state.fuel);
    nearest = Math.min(nearest, gap);
  }
  expect(wolf.mode).toBe("prowl");
  expect(nearest).toBeGreaterThan(CONFIG.fire.animalGap - 1);
  expect(state.player.hp).toBe(100);
});
test("a wolf by the fire attacks whoever leaves the firelight", () => {
  const sim = arena();
  const { state } = sim;
  state.elapsed = DAYLIGHT_SECONDS + 1;
  state.fuel = 200;
  const edge = fireRadius(200);
  spawnEnemy(state, {
    kind: "wolf",
    level: 1,
    position: { x: 0, z: edge + CONFIG.fire.animalGap + 3 },
  });
  run(sim, 5);
  state.player.position = { x: 0, z: edge + 3 };
  state.player.hp = 1e6;
  run(sim, 15);
  expect(state.player.harm).toBe("wolf");
});
test("a raid comes once, at night, on every fifth day", () => {
  const sim = arena(5);
  const raiders = () => sim.state.enemies.filter((e) => e.raid).length;
  sim.step(TICK);
  expect(raiders()).toBe(0);
  sim.state.elapsed = 4 * DAY_SECONDS + DAYLIGHT_SECONDS + 1;
  sim.step(TICK);
  sim.step(TICK);
  expect(raiders()).toBe(raidSize(5));
});
test("raids and packs grow slowly and stay limited", () => {
  expect([5, 20, 60, 80, 95].map(raidSize)).toEqual([2, 3, 5, 6, 6]);
  expect([1, 6, 18, 99].map((day) => packSize(day, 0))).toEqual([1, 2, 4, 4]);
  expect(packSize(1, 1)).toBe(1);
});
test("the first morning is quiet, the first night brings hunters", () => {
  const sim = new Simulation(42, createState(42));
  const hunters = () => sim.state.enemies.filter((e) => e.hunter).length;
  run(sim, 30);
  expect(hunters()).toBe(0);
  sim.state.player.position = { x: 0, z: 60 };
  sim.state.player.hp = 1e6;
  sim.state.elapsed = sim.state.nextHuntAt = DAYLIGHT_SECONDS + 1;
  sim.step(TICK);
  expect(hunters()).toBe(1);
  expect(sim.takeCues().map((cue) => cue.kind)).toContain("howl");
});
test("corpses and hunters that lost the trail leave the save", () => {
  const sim = arena();
  const corpse = facingWolf(sim);
  sim.hitEnemy(corpse, 1000);
  spawnEnemy(sim.state, {
    kind: "wolf",
    level: 1,
    position: { x: 0, z: 240 },
    hunter: true,
  });
  sim.step(TICK);
  expect(sim.state.enemies).toEqual([corpse]);
  run(sim, 26);
  expect(sim.state.enemies).toEqual([]);
});
test("a pack spreads around the player instead of stacking", () => {
  const sim = arena();
  sim.state.player.hp = 1e6;
  const pack = [0, 1, 2, 3].map((i) =>
    spawnEnemy(sim.state, {
      kind: "wolf",
      level: 1,
      position: { x: i * 0.1, z: 9 },
      mode: "track",
    }),
  );
  run(sim, 5);
  const gaps = pack.flatMap((a, i) =>
    pack.slice(i + 1).map((b) => distance(a.position, b.position)),
  );
  expect(Math.min(...gaps)).toBeGreaterThan(0.6);
});
type Encounter = { kind: EnemyKind; level: Level; count: number; day: number };
function healthAfter(encounter: Encounter, spear: Level, seed: number) {
  const sim = arena(encounter.day);
  const { state } = sim;
  state.player.spear = spear;
  state.player.slot = 2;
  for (let i = 0; i < encounter.count; i++) {
    const angle = (i * Math.PI * 2) / encounter.count + seed;
    spawnEnemy(state, {
      kind: encounter.kind,
      level: encounter.level,
      position: { x: Math.sin(angle) * 9, z: 4 + Math.cos(angle) * 9 },
      mode: "track",
      raid: encounter.kind === "human",
    });
  }
  fight(sim, { dodgeChance: 0.5, seed })(30);
  return state.player.hp;
}
test("an average fighter with the starter spear survives the first raid hurt", () => {
  const raid = { kind: "human", level: 1, count: raidSize(5), day: 5 } as const;
  const results = Array.from({ length: 12 }, (_, i) => healthAfter(raid, 1, i));
  const average = results.reduce((a, b) => a + b) / results.length;
  expect(Math.min(...results)).toBeGreaterThan(0);
  expect(average).toBeGreaterThan(50);
  expect(average).toBeLessThan(97);
});
