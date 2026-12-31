import { describe, test, expect } from "bun:test";
import { DAY_SECONDS, MAX_FUEL, MAX_STAMINA } from "../../src/domain/constants";
import { createState, dayFrom, isNight } from "../../src/domain/rules";
import {
  saveGame,
  readSave,
  recordGame,
  readRecord,
  SAVE_KEY,
  type Store,
} from "../../src/domain/storage";
import type { State } from "../../src/domain/types";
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
  expect(state.version).toBe(4);
  expect(state.enemies[0]!.altitude).toBe(0);
  expect(state.structures).toEqual([]);
  expect(dayFrom(state.elapsed)).toBe(12);
  expect(isNight(state.elapsed)).toBe(true);
  expect(state.player.axe).toBe(2);
  expect(state.player.stamina).toBe(MAX_STAMINA);
  expect(state.plants[0]!.plantedAt).toBe(DAY_SECONDS * 10);
  expect(state.enemies.map((e) => e.id)).toEqual(["E1"]);
  expect(state.enemies[0]!.phase).toBe("ready");
});
describe("a version 2 save with 10-minute days", () => {
  const V2_DAY_SECONDS = 600;
  const loadV2 = (changes: Partial<State>) => {
    const store = memory();
    const old = { ...createState(7), ...changes, version: 2 };
    store.setItem(SAVE_KEY, JSON.stringify(old));
    return readSave(store)!;
  };
  test("keeps its day and time of day", () => {
    const at = (hour: number) =>
      loadV2({ elapsed: V2_DAY_SECONDS * 11 + hour }).elapsed;
    expect(dayFrom(at(0))).toBe(12);
    expect(isNight(at(359))).toBe(false);
    expect(isNight(at(360))).toBe(true);
    expect(dayFrom(at(599))).toBe(12);
  });
  test("keeps the age of plants in days", () => {
    const position = { x: 50, z: 0 };
    const { plants } = loadV2({
      elapsed: V2_DAY_SECONDS * 11,
      plants: [{ id: "P1", position, plantedAt: V2_DAY_SECONDS * 10 }],
    });
    expect(plants[0]!.plantedAt).toBe(DAY_SECONDS * 10);
  });
  test("keeps the seconds until the next hunt", () => {
    const state = loadV2({ elapsed: 6000, nextHuntAt: 6045 });
    expect(state.nextHuntAt - state.elapsed).toBe(45);
  });
  test("keeps its fuel up to the new limit", () => {
    expect(loadV2({ fuel: 200 }).fuel).toBe(200);
    expect(loadV2({ fuel: 1800 }).fuel).toBe(MAX_FUEL);
  });
  test("is converted only once", () => {
    const store = memory();
    const state = loadV2({ elapsed: 6000 });
    saveGame(store, state);
    expect(readSave(store)).toEqual(state);
  });
});
describe("a save of a game with another day length", () => {
  const reload = (changes: Record<string, unknown>) => {
    const store = memory();
    const save = { ...createState(7), ...changes };
    store.setItem(SAVE_KEY, JSON.stringify(save));
    return readSave(store)!;
  };
  test("keeps its day, hour and the wait for the next hunt", () => {
    const state = reload({ daySeconds: 100, elapsed: 1150, nextHuntAt: 1160 });
    expect(state.elapsed).toBe(DAY_SECONDS * 11.5);
    expect(state.nextHuntAt - state.elapsed).toBe(10);
    expect(state.daySeconds).toBe(DAY_SECONDS);
  });
  test("version 3 always had 5-minute days and gets an empty workshop", () => {
    const old: Record<string, unknown> = { ...createState(7), version: 3 };
    for (const added of ["daySeconds", "tableLogs", "planks", "structures"])
      delete old[added];
    const state = reload({ ...old, version: 3, elapsed: 300 * 4 });
    expect(dayFrom(state.elapsed)).toBe(5);
    expect(state.planks).toBe(0);
    expect(state.player.kits).toEqual({
      fence: 0,
      torch: 0,
      tower: 0,
      gate: 0,
      trap: 0,
      bell: 0,
    });
  });
});
test("a save from before the gates keeps its kits and can hold a gate", () => {
  const store = memory();
  const state = createState(7);
  state.player.name = "Host";
  const kits = { fence: 2, torch: 0, tower: 1 };
  const old = { ...state, player: { ...state.player, kits } };
  store.setItem(SAVE_KEY, JSON.stringify(old));
  const { player } = readSave(store)!;
  expect(player.kits).toEqual({ ...kits, gate: 0, trap: 0, bell: 0 });
  expect(player.name).toBe("Host");
});
test("crates survive a reload, and an old save has none", () => {
  const store = memory();
  const old: Partial<State> = createState(7);
  delete old.crates;
  store.setItem(SAVE_KEY, JSON.stringify(old));
  expect(readSave(store)!.crates).toEqual([]);
  const state = createState(7);
  state.crates = [{ id: "K1", kind: "gate", position: { x: 9, z: 1 } }];
  saveGame(store, state);
  expect(readSave(store)!.crates).toEqual(state.crates);
});
test("a save from an unknown version is ignored", () => {
  const store = memory();
  store.setItem(SAVE_KEY, JSON.stringify({ ...createState(1), version: 5 }));
  expect(readSave(store)).toBe(null);
});
