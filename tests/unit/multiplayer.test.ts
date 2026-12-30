import { describe, expect, test } from "bun:test";
import {
  DAY_SECONDS,
  DOWN_SECONDS,
  RETURN_HP,
  REVIVE_SECONDS,
  REVIVED_HP,
} from "../../src/domain/constants";
import { Barriers } from "../../src/domain/barriers";
import { spawnEnemy, updateEnemy } from "../../src/domain/enemies";
import { distance } from "../../src/domain/math";
import { preyFor, watchedFriend } from "../../src/domain/players";
import { createPlayer, createState } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import {
  sharedPackSize,
  sharedRaidSize,
  updateSpawns,
} from "../../src/domain/spawns";
import { readSave, SAVE_KEY, saveGame } from "../../src/domain/storage";
import type { State } from "../../src/domain/types";
const SEED = 18321;
const TICK = 1 / 60;
/** A quiet forest with the host and one friend beside each other. */
function team() {
  const sim = new Simulation(SEED);
  const { state } = sim;
  state.enemies = [];
  state.nextHuntAt = Infinity;
  const friend = createPlayer("P2", "Ona");
  state.player.name = "Jonas";
  state.companions.push(friend);
  state.player.position = { x: 30, z: 0 };
  friend.position = { x: 31.5, z: 0 };
  return { sim, state, host: state.player, friend };
}
function run(sim: Simulation, seconds: number) {
  for (let t = 0; t < seconds; t += TICK) sim.step(TICK);
}
describe("falling and help", () => {
  test("a hurt friend falls instead of ending the game", () => {
    const { sim, state, friend } = team();
    friend.hp = 0;
    sim.step(TICK);
    expect(friend.condition).toBe("down");
    expect(state.dead).toBe(false);
  });
  test("a friend who stays close lifts the fallen player", () => {
    const { sim, host, friend } = team();
    friend.hp = 0;
    sim.step(TICK);
    sim.interact({ kind: "companion", player: friend }, host);
    run(sim, REVIVE_SECONDS + 0.1);
    expect(friend.condition).toBe("up");
    expect(friend.hp).toBe(REVIVED_HP);
  });
  test("help stops when the helper walks away", () => {
    const { sim, host, friend } = team();
    friend.hp = 0;
    sim.step(TICK);
    sim.interact({ kind: "companion", player: friend }, host);
    run(sim, REVIVE_SECONDS / 2);
    host.position = { x: 50, z: 0 };
    run(sim, REVIVE_SECONDS);
    expect(friend.condition).toBe("down");
    expect(friend.revival).toBe(0);
  });
  test("without help the player is out and the bag lies on the ground", () => {
    const { sim, state, friend } = team();
    friend.inventory = ["log", "coal"];
    friend.hp = 0;
    run(sim, DOWN_SECONDS + 0.1);
    expect(friend.condition).toBe("out");
    expect(friend.inventory).toEqual([]);
    expect(state.drops.map(({ kind }) => kind)).toEqual(["log", "coal"]);
  });
  test("the player comes back at dawn only while the fire burns", () => {
    for (const fuel of [0, 100]) {
      const { sim, state, friend } = team();
      Object.assign(friend, { condition: "out", hp: 0 });
      state.elapsed = DAY_SECONDS - TICK / 2;
      state.fuel = fuel;
      state.leftoverDay = state.raidDay = 1;
      sim.step(TICK);
      expect(friend.condition).toBe(fuel ? "up" : "out");
      expect(friend.hp).toBeCloseTo(fuel ? RETURN_HP : 0, 0);
      expect(friend.placements).toBe(fuel ? 1 : 0);
    }
  });
  test("the game ends when nobody stands", () => {
    const { sim, state, host, friend } = team();
    host.hp = 0;
    sim.step(TICK);
    expect(state.dead).toBe(false);
    friend.hp = 0;
    sim.step(TICK);
    expect(state.dead).toBe(true);
  });
  test("a friend who left cannot keep the game alive", () => {
    const { sim, state, host, friend } = team();
    friend.isConnected = false;
    host.hp = 0;
    sim.step(TICK);
    expect(state.dead).toBe(true);
  });
  test("a fallen player can neither fight nor feed the fire", () => {
    const { sim, state, friend } = team();
    friend.condition = "down";
    friend.inventory = ["log"];
    friend.position = { x: 1, z: 1 };
    expect(sim.feedFire(friend)).toBe(false);
    expect(sim.attack(null, friend)).toBe(false);
    expect(sim.target(friend)).toBeNull();
    expect(state.fuel).toBe(0);
  });
});
describe("shared world", () => {
  test("a found tool serves the whole team, fuel only the finder", () => {
    const { sim, host, friend } = team();
    const chestWith = (kind: string) =>
      sim.world.chests.find((chest) => chest.loot.kind === kind)!;
    const upgrade = sim.world.chests.find(({ id }) => id === "S0")!;
    for (const chest of [upgrade, chestWith("resource")]) {
      sim.openChest(chest.id, friend);
      sim.openChest(chest.id, friend);
    }
    expect(host.spear).toBe(1);
    expect(friend.spear).toBe(1);
    expect(friend.inventory).toHaveLength(1);
    expect(host.inventory).toHaveLength(0);
  });
  test("two players cannot take the same thing", () => {
    const { sim, state, host, friend } = team();
    const resource = {
      id: "D1",
      kind: "log",
      position: { x: 30, z: 1 },
    } as const;
    state.drops.push(resource);
    sim.interact({ kind: "resource", resource }, host);
    sim.interact({ kind: "resource", resource }, friend);
    expect(host.inventory).toEqual(["log"]);
    expect(friend.inventory).toEqual([]);
  });
  test("personal messages carry the player, news of the world do not", () => {
    const { sim, friend } = team();
    sim.plant(friend);
    sim.emit("Žinia");
    expect(sim.events.map(({ playerId }) => playerId ?? "all")).toEqual([
      "P2",
      "all",
    ]);
  });
});
describe("enemies against a team", () => {
  test("animals hunt the nearest player away from the fire", () => {
    const { state, host, friend } = team();
    state.fuel = 100;
    host.position = { x: 2, z: 0 };
    friend.position = { x: -60, z: 0 };
    const near = { kind: "wolf", position: { x: 20, z: 0 } };
    expect(preyFor(near, state)).toBe(friend);
    expect(preyFor({ ...near, kind: "human" }, state)).toBe(host);
  });
  test("a bite hurts only the bitten player", () => {
    const { sim, state, host, friend } = team();
    host.position = { x: 60, z: 0 };
    const wolf = spawnEnemy(state, {
      kind: "wolf",
      level: 1,
      position: { x: 32, z: 2 },
      mode: "attack",
    });
    for (let t = 0; t < 3; t += TICK)
      updateEnemy(wolf, {
        state,
        trees: sim.trees,
        barriers: new Barriers(),
        cues: [],
        dt: TICK,
      });
    expect(friend.hp).toBeLessThan(100);
    expect(host.hp).toBe(100);
  });
  test("raids and packs grow with every friend, up to a limit", () => {
    expect([1, 2, 3, 4].map((n) => sharedRaidSize(2, n))).toEqual([2, 3, 4, 5]);
    expect(sharedRaidSize(6, 4)).toBe(12);
    expect([1, 2, 4].map((n) => sharedPackSize(4, n))).toEqual([4, 5, 6]);
  });
  test("a hunt starts near one of the players", () => {
    const { state, host, friend } = team();
    host.position = { x: 200, z: 0 };
    friend.position = { x: -200, z: 0 };
    state.elapsed = 2 * DAY_SECONDS;
    state.nextHuntAt = 0;
    updateSpawns({ state, cues: [], notify: () => {} });
    const [hunter] = state.enemies;
    const gaps = [host, friend].map((p) =>
      distance(p.position, hunter!.position),
    );
    expect(Math.min(...gaps)).toBeLessThan(70);
  });
});
describe("saves", () => {
  function storage(content?: unknown) {
    const data = new Map<string, string>();
    if (content) data.set(SAVE_KEY, JSON.stringify(content));
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };
  }
  test("a save from before the shared game still loads", () => {
    const old = structuredClone(createState(SEED)) as Partial<State>;
    delete old.companions;
    delete old.guestKeys;
    delete (old.player as Partial<State["player"]>).condition;
    const state = readSave(storage(old))!;
    expect(state.companions).toEqual([]);
    expect(state.player.condition).toBe("up");
  });
  test("friends are away after loading, and a fallen host stands again", () => {
    const { state, host } = team();
    host.condition = "down";
    host.hp = 0;
    const store = storage();
    saveGame(store, state);
    const loaded = readSave(store)!;
    expect(loaded.companions.map((c) => c.isConnected)).toEqual([false]);
    expect(loaded.player.condition).toBe("up");
    expect(loaded.player.hp).toBe(REVIVED_HP);
  });
});
describe("watching a friend", () => {
  test("only a player who is out watches a standing friend", () => {
    const { state, host, friend } = team();
    expect(watchedFriend(state)).toBeUndefined();
    host.condition = "down";
    expect(watchedFriend(state)).toBeUndefined();
    host.condition = "out";
    expect(watchedFriend(state)).toBe(friend);
    friend.condition = "down";
    expect(watchedFriend(state)).toBeUndefined();
  });
});
