import { describe, expect, test } from "bun:test";
import { CONFIG } from "../../src/config";
import {
  DAY_SECONDS,
  DAYLIGHT_SECONDS,
  DIFFICULTIES,
  MAX_STAMINA,
  RUN_SPEED,
} from "../../src/domain/constants";
import { spawnEnemy } from "../../src/domain/enemies";
import { lootOf } from "../../src/domain/loot";
import {
  createState,
  enemyStats,
  predatorStrength,
  readDifficulty,
} from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import { readSave, SAVE_KEY, saveGame } from "../../src/domain/storage";
import type { Difficulty, EnemyKind, State } from "../../src/domain/types";

const TICK = 1 / 60;
const SEED = 42;
const { fullStrengthDay, firstDayShare } = CONFIG.predatorGrowth;

const nightOf = (day: number) => (day - 1) * DAY_SECONDS + DAYLIGHT_SECONDS + 1;

function game(difficulty: Difficulty, changes: Partial<State> = {}) {
  const state = { ...createState(SEED, difficulty), ...changes };
  state.nextHuntAt = Infinity;
  state.player.hp = 1e9;
  return new Simulation(SEED, state);
}

/** Everybody whom the raid of this day brings. */
function raidersOf(difficulty: Difficulty, day: number) {
  const sim = game(difficulty, { elapsed: nightOf(day) });
  sim.step(TICK);
  return sim.state.enemies.filter(({ raid }) => raid);
}

const kindsOf = (enemies: { kind: EnemyKind }[]) =>
  new Set(enemies.map(({ kind }) => kind));

function memory() {
  const entries = new Map<string, string>();
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => void entries.set(key, value),
    removeItem: (key: string) => void entries.delete(key),
  };
}

describe("the enemies of a difficulty", () => {
  test.each([
    ["easy", ["human"]],
    ["medium", ["human", "thrower"]],
    ["hard", ["brute", "chief", "human", "thrower"]],
  ] as const)("a late raid on %s brings %p", (difficulty, kinds) => {
    expect([...kindsOf(raidersOf(difficulty, 95))].sort()).toEqual([...kinds]);
  });

  test("raids have the same size on every difficulty", () => {
    const sizes = DIFFICULTIES.map((level) => raidersOf(level, 95).length);
    expect(new Set(sizes).size).toBe(1);
  });

  test.each([
    ["easy", false, false],
    ["medium", true, false],
    ["hard", true, true],
  ] as const)(
    "landmarks on %s have a thrower: %p, a giant: %p",
    (difficulty, hasThrower, hasBrute) => {
      const { state } = new Simulation(SEED, undefined, difficulty);
      const guards = state.enemies.filter(({ lair }) => lair);
      expect(guards).toHaveLength(9);
      expect(kindsOf(guards).has("thrower")).toBe(hasThrower);
      expect(kindsOf(guards).has("brute")).toBe(hasBrute);
    },
  );

  test.each(DIFFICULTIES)("the chief leads the last wave on %s", (level) => {
    const { waveSeconds } = CONFIG.finale;
    const sim = game(level, {
      elapsed: nightOf(31) + waveSeconds.at(-1)!,
      siegeDay: 31,
      siegeWaves: waveSeconds.length - 1,
    });
    sim.step(TICK);
    const chiefs = sim.state.enemies.filter(({ kind }) => kind === "chief");
    expect(chiefs).toHaveLength(1);
  });

  test("radio parts stay renewable without giants", () => {
    const parts = raidersOf("easy", 25)
      .flatMap((raider) => lootOf(raider, { seed: SEED, elapsed: 0 }))
      .filter((kind) => kind === "part");
    expect(parts).toHaveLength(1);
  });
});

describe("running", () => {
  test("never tires on easy", () => {
    const sim = game("easy");
    for (let t = 0; t < 60; t += 1)
      expect(sim.paceMovement(true, 1)).toBe(RUN_SPEED);
    expect(sim.state.player.stamina).toBe(MAX_STAMINA);
  });

  test.each(["medium", "hard"] as const)("tires on %s", (level) => {
    const sim = game(level);
    sim.paceMovement(true, 2);
    expect(sim.state.player.stamina).toBeLessThan(MAX_STAMINA);
  });
});

describe("predators grow", () => {
  const wolf = { kind: "wolf", level: 1 } as const;
  const [full] = CONFIG.enemies.wolf.levels;

  test("from a share of their strength to all of it", () => {
    expect(predatorStrength(1)).toBe(firstDayShare);
    expect(predatorStrength(fullStrengthDay)).toBe(1);
    expect(predatorStrength(99)).toBe(1);
    expect(enemyStats(wolf, 1).hp).toBe(Math.round(full.hp * firstDayShare));
    expect(enemyStats(wolf, fullStrengthDay)).toEqual(full);
  });

  test("a little every day", () => {
    for (let day = 1; day < fullStrengthDay; day++)
      expect(predatorStrength(day + 1)).toBeGreaterThan(predatorStrength(day));
  });

  test("but wild people do not", () => {
    const human = { kind: "human", level: 1 } as const;
    expect(enemyStats(human, 1)).toEqual(CONFIG.enemies.human.levels[0]);
  });

  test("also when they already live in the forest", () => {
    const sim = game("hard", { elapsed: DAY_SECONDS - TICK / 2 });
    const position = { x: 0, z: 300 };
    const healthy = spawnEnemy(sim.state, { ...wolf, position });
    const wounded = spawnEnemy(sim.state, {
      ...wolf,
      position: { x: 0, z: -300 },
    });
    wounded.hp = 5;
    sim.step(TICK);
    expect(healthy.hp).toBe(enemyStats(wolf, 2).hp);
    expect(wounded.hp).toBeGreaterThanOrEqual(5);
    expect(wounded.hp).toBeLessThan(healthy.hp);
  });
});

describe("the chosen difficulty", () => {
  test("is saved with the forest", () => {
    const store = memory();
    saveGame(store, createState(SEED, "easy"));
    expect(readSave(store)!.difficulty).toBe("easy");
  });

  test("is hard in an old save, and its animals fit to their day", () => {
    const store = memory();
    const old: Partial<State> = createState(SEED);
    old.enemies = [
      { ...new Simulation(SEED).state.enemies[0]!, kind: "wolf", hp: 999 },
    ];
    delete old.difficulty;
    store.setItem(SAVE_KEY, JSON.stringify(old));
    const { difficulty, enemies } = readSave(store)!;
    expect(difficulty).toBe("hard");
    expect(enemies[0]!.hp).toBe(enemyStats(enemies[0]!, 1).hp);
  });

  test("is the middle one before anybody has chosen", () => {
    expect(readDifficulty("")).toBe("medium");
    expect(readDifficulty("easy")).toBe("easy");
  });
});
