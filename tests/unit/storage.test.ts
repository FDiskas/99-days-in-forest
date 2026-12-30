import { test, expect } from "bun:test";
import { DAY_SECONDS, MAX_STAMINA } from "../../src/domain/constants";
import { createState, dayFrom, isNight } from "../../src/domain/rules";
import {
  saveGame,
  readSave,
  recordGame,
  readRecord,
  SAVE_KEY,
  type Store,
} from "../../src/domain/storage";
function memory(): Store {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}
test("single compact save survives reload, death deletes and record remains", () => {
  const store = memory(),
    state = createState(42);
  state.elapsed = DAY_SECONDS * 101;
  state.treeHp.T4 = 0;
  expect(saveGame(store, state)).toBe(true);
  expect(readSave(store)).toEqual(state);
  expect(store.getItem(SAVE_KEY)!.length).toBeLessThan(2000);
  expect(recordGame(store, state.elapsed)).toBe(101);
  state.dead = true;
  state.player.hp = 0;
  saveGame(store, state);
  expect(readSave(store)).toBe(null);
  expect(readRecord(store)).toBe(101);
});
test("quota failure returns false", () => {
  const store = memory();
  store.setItem = () => {
    throw new Error("QuotaExceeded");
  };
  expect(saveGame(store, createState(1))).toBe(false);
});
test("a version 1 save keeps its day, time of day and equipment", () => {
  const store = memory();
  const { player, ...current } = createState(7);
  for (const added of ["scoutDay", "nextHuntAt"])
    Reflect.deleteProperty(current, added);
  for (const added of ["stamina", "exhausted"])
    Reflect.deleteProperty(player, added);
  const old = {
    ...current,
    version: 1,
    elapsed: 120 * 11 + 80,
    fuel: 40,
    nightSpawnTime: 1390,
    player: { ...player, axe: 2 },
    plants: [{ id: "P1", position: { x: 50, z: 0 }, plantedAt: 120 * 10 }],
    enemies: [
      {
        id: "E1",
        kind: "human",
        level: 1,
        position: { x: 30, z: 0 },
        hp: 12,
        heading: 0,
        mode: "raid",
        cooldown: 0,
        target: { x: 0, z: 0 },
        raid: true,
        wander: 0,
      },
      { id: "E2", kind: "wolf", level: 1, hp: 0, position: { x: 9, z: 9 } },
    ],
  };
  store.setItem(SAVE_KEY, JSON.stringify(old));
  const state = readSave(store)!;
  expect(state.version).toBe(2);
  expect(dayFrom(state.elapsed)).toBe(12);
  expect(isNight(state.elapsed)).toBe(true);
  expect(state.player.axe).toBe(2);
  expect(state.player.stamina).toBe(MAX_STAMINA);
  expect(state.plants[0]!.plantedAt).toBe(DAY_SECONDS * 10);
  expect(state.enemies.map((e) => e.id)).toEqual(["E1"]);
  expect(state.enemies[0]!.phase).toBe("ready");
});
test("a save from an unknown version is ignored", () => {
  const store = memory();
  store.setItem(SAVE_KEY, JSON.stringify({ ...createState(1), version: 3 }));
  expect(readSave(store)).toBe(null);
});
