import { test, expect } from "bun:test";
import { Simulation } from "../../src/domain/simulation";
import {
  createState,
  addFuel,
  canPlant,
  capacity,
  dayFrom,
  fireRadius,
  isNight,
  safeAt,
} from "../../src/domain/rules";
import { Barriers } from "../../src/domain/barriers";
import { generateWorld, Grid, starterChest } from "../../src/domain/world";
import {
  canSee,
  smells,
  spawnEnemy,
  updateEnemy,
} from "../../src/domain/enemies";
import {
  radius,
  screenBearing,
  headingLabel,
  towards,
} from "../../src/domain/math";
import {
  AXE_DAMAGE,
  DAYLIGHT_SECONDS,
  DAY_SECONDS,
  FIRE_HEALING_PER_SECOND,
  FUEL_SECONDS,
  MAX_FUEL,
  NIGHT_SECONDS,
  PLANT_DISTANCE,
  PLANT_GROWTH_SECONDS,
  WORLD_RADIUS,
} from "../../src/domain/constants";
import type { Level, Obstacle, State, Tree } from "../../src/domain/types";
const emptySim = () => {
  const state = createState(42);
  state.nextHuntAt = Infinity;
  return new Simulation(42, state);
};
/** Somebody with a bag of this level and no pouch. */
const ownerOf = (bag: Level) => ({ bag, hasPouch: false });
const noTrees = new Grid<Tree>([]);
const tick = (state: State, trees = noTrees, dt = 0.1) => ({
  state,
  trees,
  obstacles: new Grid<Obstacle>([]),
  barriers: new Barriers(),
  cues: [],
  dt,
});
test("camp compass is relative to camera and clockwise HUD rotation", () => {
  const p = { x: 12, z: 21 };
  for (const yaw of [
    0,
    Math.PI / 2,
    Math.PI,
    -Math.PI / 2,
    Math.PI * 7 + 0.1,
    -Math.PI * 9 - 0.1,
  ]) {
    const ahead = towards(p, yaw, 10),
      right = towards(p, yaw - Math.PI / 2, 10),
      left = towards(p, yaw + Math.PI / 2, 10),
      behind = towards(p, yaw + Math.PI, 10);
    expect(screenBearing(p, ahead, yaw)).toBeCloseTo(0);
    expect(screenBearing(p, right, yaw)).toBeCloseTo(Math.PI / 2);
    expect(screenBearing(p, left, yaw)).toBeCloseTo(-Math.PI / 2);
    expect(Math.abs(screenBearing(p, behind, yaw))).toBeCloseTo(Math.PI);
  }
  expect(headingLabel(0)).toBe("P");
  expect(headingLabel(Math.PI / 2)).toBe("R");
  expect(headingLabel(Math.PI)).toBe("Š");
  expect(headingLabel(-Math.PI / 2)).toBe("V");
  expect(headingLabel((Math.PI * 5) / 2)).toBe("R");
});
test("deterministic finite forest and chests", () => {
  const a = generateWorld(42),
    b = generateWorld(42);
  expect(a).toEqual(b);
  expect(a).not.toEqual(generateWorld(43));
  expect(a.trees.length).toBeGreaterThan(1500);
  expect(a.chests.length).toBeGreaterThan(20);
  expect(a.trees.every((t) => radius(t.position) < WORLD_RADIUS)).toBe(true);
});
test("every world hides a level one spear 34 to 44 metres from camp", () => {
  for (let seed = 0; seed < 25; seed++) {
    const { position, loot } = starterChest(generateWorld(seed));
    expect(loot).toEqual({ kind: "upgrade", tool: "spear", level: 1 });
    expect(radius(position)).toBeGreaterThanOrEqual(34);
    expect(radius(position)).toBeLessThanOrEqual(44);
  }
});
test("day and night clock continues past 99", () => {
  expect(dayFrom(0)).toBe(1);
  expect(DAYLIGHT_SECONDS).toBe(3 * 60);
  expect(NIGHT_SECONDS).toBe(2 * 60);
  expect(dayFrom(DAY_SECONDS)).toBe(2);
  expect(dayFrom(DAY_SECONDS * 99)).toBe(100);
  expect(isNight(DAYLIGHT_SECONDS - 0.1)).toBe(false);
  expect(isNight(DAYLIGHT_SECONDS)).toBe(true);
  expect(isNight(DAY_SECONDS)).toBe(false);
});
test("any fuel ignites the fire for its own burning time", () => {
  for (const kind of ["coal", "gas", "seed", "log"] as const) {
    const state = createState(2);
    state.player.inventory = [kind];
    expect(addFuel(state, 0)).toBe(kind);
    expect(state.fuel).toBe(FUEL_SECONDS[kind]);
  }
});
test("fuel adds up and extends the safe territory", () => {
  const s = createState(1);
  s.player.inventory = ["coal", "log"];
  addFuel(s, 0);
  addFuel(s, 0);
  expect(s.fuel).toBe(FUEL_SECONDS.coal + FUEL_SECONDS.log);
  expect(fireRadius(s.fuel)).toBeGreaterThan(fireRadius(FUEL_SECONDS.log));
  expect(fireRadius(0)).toBe(0);
  expect(safeAt({ x: 1, z: 1 }, 0)).toBe(false);
  expect(canPlant({ x: 1, z: 1 }, 0)).toBe(false);
  expect(canPlant({ x: 50, z: 0 }, 0)).toBe(true);
});
test("one full starting bag of logs lasts a night", () => {
  expect(capacity(ownerOf(1)) * FUEL_SECONDS.log).toBeGreaterThanOrEqual(
    NIGHT_SECONDS,
  );
});
test("a full campfire refuses more fuel", () => {
  const sim = emptySim();
  sim.state.player.position = { x: 0, z: 3 };
  sim.state.player.inventory = ["log"];
  sim.state.fuel = MAX_FUEL;
  expect(sim.feedFire()).toBe(false);
  expect(sim.state.player.inventory).toEqual(["log"]);
});
test("each 45 HP tree takes 15, 9, 5 hits, drops 3 logs and seed", () => {
  for (const level of [1, 2, 3] as Level[]) {
    const sim = emptySim(),
      tree = sim.world.trees[0]!;
    sim.state.player.axe = level;
    let hits = 0;
    while (sim.treeAlive(tree)) {
      expect(sim.chop(tree, AXE_DAMAGE[level])).toBe(true);
      hits++;
    }
    expect(hits).toBe([0, 15, 9, 5][level]!);
    expect(sim.state.drops.filter((d) => d.kind === "log")).toHaveLength(3);
    expect(sim.state.drops.filter((d) => d.kind === "seed")).toHaveLength(1);
  }
});
test("a tree needs an axe of its own level", () => {
  const sim = emptySim();
  const canChop = (level: Level, axe: Level) => {
    sim.state.player.axe = axe;
    return sim.chop(
      sim.world.trees.find((t) => t.level === level)!,
      1,
    );
  };
  const axesFor = (level: Level) =>
    ([1, 2, 3] as const).filter((axe) => canChop(level, axe));
  expect(axesFor(1)).toEqual([1, 2, 3]);
  expect(axesFor(2)).toEqual([2, 3]);
  expect(axesFor(3)).toEqual([3]);
});
test.each([
  [1, 45, 3],
  [2, 90, 4],
  [3, 135, 5],
] as const)(
  "a tree of level %i has %i HP and gives %i logs",
  (level, hp, logs) => {
    const sim = emptySim();
    sim.state.player.axe = 3;
    const tree = sim.world.trees.find((t) => t.level === level)!;
    sim.chop(tree, hp - 1);
    expect(sim.state.drops).toEqual([]);
    sim.chop(tree, 1);
    const kinds = sim.state.drops.map(({ kind }) => kind);
    expect(kinds).toEqual([...Array(logs).fill("log"), "seed"]);
  },
);
test("trees of level three grow only far from the camp", () => {
  const giants = generateWorld(42).trees.filter((t) => t.level === 3);
  expect(giants.length).toBeGreaterThan(100);
  expect(
    Math.min(...giants.map(({ position }) => radius(position))),
  ).toBeGreaterThanOrEqual(150);
});
test("bags do not stack", () => {
  const sim = emptySim();
  expect(capacity(ownerOf(1))).toBe(5);
  expect(capacity(ownerOf(2))).toBe(10);
  expect(capacity(ownerOf(3))).toBe(15);
  sim.state.player.inventory = ["log", "log", "log", "log", "log"];
  const resource = sim.activeResources[0]!;
  sim.interact({ kind: "resource", resource });
  expect(sim.state.player.inventory).toHaveLength(5);
  expect(sim.state.collected).not.toContain(resource.id);
});
test("planting requires open ground outside both zones and grows in three days", () => {
  const sim = emptySim();
  sim.state.player.inventory = ["seed"];
  sim.state.player.position = { x: 1, z: 1 };
  expect(sim.plant()).toBe(false);
  sim.state.player.position = { x: 55, z: 0 };
  expect(sim.plant()).toBe(true);
  const count = sim.world.trees.length;
  sim.state.elapsed = PLANT_GROWTH_SECONDS;
  sim.step(0);
  expect(sim.world.trees).toHaveLength(count + 1);
  expect(sim.state.plants).toHaveLength(1);
});
/** A player on open ground who looks along the x axis. */
function gardener() {
  const sim = emptySim();
  const { player } = sim.state;
  player.inventory = ["seed", "seed"];
  player.position = { x: 55, z: 0 };
  player.yaw = Math.PI / 2;
  return sim;
}
test("a seed goes into the ground in front of the player", () => {
  const sim = gardener();
  sim.plant();
  const [plant] = sim.state.plants;
  expect(plant!.position.x).toBeCloseTo(55 + PLANT_DISTANCE);
  expect(plant!.position.z).toBeCloseTo(0);
});
test("two seeds do not share one place", () => {
  const sim = gardener();
  expect(sim.plant()).toBe(true);
  expect(sim.plant()).toBe(false);
  expect(sim.state.player.inventory).toEqual(["seed"]);
});
test("a seed does not go through a fence", () => {
  const sim = gardener();
  sim.state.structures.push({
    id: "B1",
    kind: "fence",
    position: { x: 55 + PLANT_DISTANCE / 2, z: 0 },
    yaw: Math.PI / 2,
  });
  expect(sim.plant()).toBe(false);
});
const growthNews = (sim: Simulation) =>
  sim.events.filter(({ message }) => message.includes("išaugo")).length;
test("the player hears once that a plant has grown, and not after a load", () => {
  const sim = gardener();
  sim.plant();
  sim.state.elapsed += PLANT_GROWTH_SECONDS;
  sim.step(0.1);
  sim.step(0.1);
  expect(growthNews(sim)).toBe(1);
  sim.state.elapsed += 60;
  const loaded = new Simulation(42, structuredClone(sim.state));
  loaded.step(0.1);
  expect(growthNews(loaded)).toBe(0);
  expect(loaded.world.trees.some(({ id }) => id === "P1")).toBe(true);
});
test("predators see less at night, and trunks hide the player", () => {
  const s = createState(1);
  s.player.position = { x: 10, z: 0 };
  const enemy = spawnEnemy(s, {
    kind: "wolf",
    level: 1,
    position: { x: 40, z: 0 },
  });
  enemy.heading = -Math.PI / 2;
  expect(canSee(enemy, s, noTrees)).toBe(true);
  const trunk: Tree = {
    id: "obstacle",
    position: { x: 25, z: 0 },
    scale: 1,
    kind: "pine",
    level: 1,
    hp: 45,
  };
  expect(canSee(enemy, s, new Grid<Tree>([trunk]))).toBe(false);
  s.elapsed = DAYLIGHT_SECONDS + 1;
  expect(canSee(enemy, s, noTrees)).toBe(false);
  expect(smells(enemy, s)).toBe(true);
});
test("firelight hides the player from predators and drives them out", () => {
  const s = createState(1);
  s.player.position = { x: 10, z: 0 };
  s.fuel = 600;
  const enemy = spawnEnemy(s, {
    kind: "wolf",
    level: 1,
    position: { x: 12, z: 0 },
  });
  expect(smells(enemy, s)).toBe(false);
  expect(canSee(enemy, s, noTrees)).toBe(false);
  for (let i = 0; i < 60; i++) updateEnemy(enemy, tick(s));
  expect(radius(enemy.position)).toBeGreaterThan(fireRadius(s.fuel));
});
test("chest upgrades replace equipment, duplicate equipment cannot be collected", () => {
  const sim = emptySim(),
    chest = sim.world.chests[0]!;
  chest.loot = { kind: "upgrade", tool: "spear", level: 2 };
  expect(sim.openChest(chest.id)).toBe(true);
  expect(sim.state.player.spear).toBe(0);
  expect(sim.openChest(chest.id)).toBe(true);
  expect(sim.state.player.spear).toBe(2);
  expect(sim.state.player.inventory).toHaveLength(0);
  const duplicate = sim.world.chests[1]!;
  duplicate.loot = { kind: "upgrade", tool: "spear", level: 2 };
  sim.openChest(duplicate.id);
  expect(sim.openChest(duplicate.id)).toBe(false);
  expect(sim.state.lootedChests).not.toContain(duplicate.id);
});
test("full bag can drop and recover items and restart extinguished fire without losing fuel", () => {
  const sim = emptySim(),
    s = sim.state;
  s.player.position = { x: 0, z: 3 };
  s.player.inventory = ["coal", "gas", "coal", "gas", "coal"];
  s.player.selected = 4;
  expect(s.player.inventory).toHaveLength(5);
  expect(sim.dropSelected()).toBe(true);
  expect(s.player.inventory).toHaveLength(4);
  expect(s.player.selected).toBe(3);
  const dropped = s.drops[0]!;
  expect(dropped.kind).toBe("coal");
  sim.interact({ kind: "resource", resource: dropped });
  expect(s.player.inventory).toHaveLength(5);
  expect(s.drops).toHaveLength(0);
  expect(sim.feedFire()).toBe(true);
  expect(s.fuel).toBe(FUEL_SECONDS.gas);
  expect(sim.feedFire()).toBe(true);
  expect(s.fuel).toBe(FUEL_SECONDS.gas + FUEL_SECONDS.coal);
});
test("health recovers only inside lit camp territory", () => {
  const sim = emptySim();
  sim.state.player.hp = 50;
  sim.state.player.position = { x: 1, z: 0 };
  sim.step(1);
  expect(sim.state.player.hp).toBe(50);
  sim.state.fuel = 60;
  sim.step(1);
  const healed = 50 + FIRE_HEALING_PER_SECOND;
  expect(sim.state.player.hp).toBeCloseTo(healed);
  sim.state.player.position = { x: 100, z: 0 };
  sim.step(1);
  expect(sim.state.player.hp).toBeCloseTo(healed);
});
