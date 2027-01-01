import { describe, expect, test } from "bun:test";
import { NUMBER_KEYS } from "../../src/control-names";
import { TABLE_LOGS } from "../../src/domain/constants";
import { smells, spawnEnemy } from "../../src/domain/enemies";
import { GARMENT_KINDS, wears } from "../../src/domain/garments";
import { towards } from "../../src/domain/math";
import { noticeShare, wound } from "../../src/domain/players";
import { canPickup, capacity, createState } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import { readSave, SAVE_KEY } from "../../src/domain/storage";
import { RECIPE_KINDS, TABLE } from "../../src/domain/structures";
import type { ResourceKind } from "../../src/domain/types";
import { itemsOf } from "../../src/domain/workshop";

const SEED = 42;
function atTable() {
  const state = createState(SEED);
  state.nextHuntAt = Infinity;
  state.enemies = [];
  state.tableLogs = TABLE_LOGS;
  const sim = new Simulation(SEED, state);
  state.player.position = towards(TABLE.position, TABLE.yaw, 1.5);
  return { sim, state, player: state.player };
}
const thingsFor = (kind: (typeof GARMENT_KINDS)[number]) =>
  itemsOf(kind).flatMap(([item, count]) =>
    Array<ResourceKind>(count).fill(item),
  );

describe("garments", () => {
  test.each(GARMENT_KINDS)("%s is made once and takes its things", (kind) => {
    const { sim, player } = atTable();
    player.inventory = thingsFor(kind);
    expect(sim.workshop.craft(kind, player)).toBe(true);
    expect(wears(player, kind)).toBe(true);
    expect(player.inventory).toEqual([]);
    player.inventory = thingsFor(kind);
    expect(sim.workshop.craft(kind, player)).toBe(false);
    expect(player.inventory).toEqual(thingsFor(kind));
  });

  test.each(GARMENT_KINDS)("%s needs every thing", (kind) => {
    const { sim, player } = atTable();
    player.inventory = thingsFor(kind).slice(1);
    expect(sim.workshop.craft(kind, player)).toBe(false);
    expect(wears(player, kind)).toBe(false);
  });

  test("an old save has none of the new ones", () => {
    const old = createState(SEED);
    for (const flag of ["hasArmor", "hasPouch", "hasBoots"])
      Reflect.deleteProperty(old.player, flag);
    old.player.hasCoat = true;
    const saved = JSON.stringify(old);
    const { player } = readSave({
      getItem: (key) => (key === SAVE_KEY ? saved : null),
      setItem: () => {},
      removeItem: () => {},
    })!;
    expect(GARMENT_KINDS.filter((kind) => wears(player, kind))).toEqual([
      "coat",
    ]);
    expect(player.hasArmor).toBe(false);
  });

  test("every recipe has a key", () => {
    expect(NUMBER_KEYS).toHaveLength(RECIPE_KINDS.length);
  });
});

describe("armor", () => {
  test("takes a quarter of every blow", () => {
    const { player } = atTable();
    expect(wound(player, 20, "wolf")).toBe(20);
    player.hasArmor = true;
    expect(wound(player, 20, "wolf")).toBe(15);
    expect(player.hp).toBe(65);
  });

  test("does not keep a player alive below zero", () => {
    const { player } = atTable();
    player.hasArmor = true;
    wound(player, 999, "bear");
    expect(player).toMatchObject({ hp: 0, harm: "bear" });
  });

  test("works in a real attack", () => {
    const healthAfterBite = (hasArmor: boolean) => {
      const { sim, state, player } = atTable();
      player.position = { x: 60, z: 0 };
      player.hasArmor = hasArmor;
      const position = { x: 60, z: 2 };
      spawnEnemy(state, { kind: "human", level: 1, position }).heading =
        Math.PI;
      for (let i = 0; i < 600 && player.hp === 100; i++) sim.step(1 / 60);
      return player.hp;
    };
    expect(healthAfterBite(false)).toBe(89);
    expect(healthAfterBite(true)).toBe(92);
  });
});

test("the pouch adds three places to every bag", () => {
  const { player } = atTable();
  player.inventory = Array<ResourceKind>(5).fill("log");
  expect(canPickup(player)).toBe(false);
  player.hasPouch = true;
  expect(canPickup(player)).toBe(true);
  expect(capacity(player)).toBe(8);
  player.bag = 3;
  expect(capacity(player)).toBe(18);
});

test("soft boots shorten the distance of smell, also for a crouching player", () => {
  const { state, player } = atTable();
  player.position = { x: 60, z: 0 };
  const position = { x: 60, z: 70 };
  const wolf = spawnEnemy(state, { kind: "wolf", level: 1, position });
  expect(smells(wolf, state)).toBe(true);
  player.hasBoots = true;
  expect(smells(wolf, state)).toBe(false);
  expect(noticeShare(player)).toBe(0.75);
  player.isCrouching = true;
  expect(noticeShare(player)).toBe(0.375);
});
