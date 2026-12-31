import { describe, expect, test } from "bun:test";
import { CONFIG } from "../../src/config";
import {
  COLD_DAMAGE_PER_SECOND,
  DAY_SECONDS,
  DAYLIGHT_SECONDS,
  TABLE_LOGS,
} from "../../src/domain/constants";
import { forecast } from "../../src/domain/forecast";
import { lootOf } from "../../src/domain/loot";
import { towards } from "../../src/domain/math";
import { createState } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import { partyOf } from "../../src/domain/spawns";
import { TABLE } from "../../src/domain/structures";
import {
  coldDamage,
  nightKind,
  nightKindOf,
  sightShare,
  type NightKind,
} from "../../src/domain/weather";
const SEED = 42;
const DAYS = Array.from({ length: 99 }, (_, i) => i + 1);
const dayOf = (kind: NightKind) =>
  DAYS.find((day) => nightKindOf(SEED, day) === kind)!;
const nightOf = (kind: NightKind) =>
  (dayOf(kind) - 1) * DAY_SECONDS + DAYLIGHT_SECONDS + 1;
const moment = (kind: NightKind) => ({ seed: SEED, elapsed: nightOf(kind) });
describe("special nights", () => {
  test("take about one night of seven", () => {
    const seeds = Array.from({ length: 60 }, (_, i) => i * 131 + 3);
    const special = seeds.flatMap((seed) =>
      DAYS.filter((day) => nightKindOf(seed, day) !== "calm"),
    );
    const share = special.length / (seeds.length * DAYS.length);
    expect(share).toBeGreaterThan(0.11);
    expect(share).toBeLessThan(0.17);
  });
  test("never come early or together with a big raid", () => {
    for (const day of DAYS)
      if (day < CONFIG.specialNights.firstDay || day % 5 === 0)
        expect(nightKindOf(SEED, day)).toBe("calm");
  });
  test("are calm by day", () => {
    const elapsed = (dayOf("fog") - 1) * DAY_SECONDS + 1;
    expect(nightKind({ seed: SEED, elapsed })).toBe("calm");
  });
  test("are announced on the day before", () => {
    const plans = createState(SEED);
    const day = DAYS.find(
      (d) =>
        nightKindOf(SEED, d + 1) !== "calm" &&
        nightKindOf(SEED, d) === "calm" &&
        d % 5,
    )!;
    expect(forecast(plans, day)).toStartWith("Rytoj naktį:");
    expect(forecast(plans, day + 1)).toStartWith("Šiąnakt:");
  });
  test("the frost is stronger, and a coat halves it", () => {
    const { player } = createState(SEED);
    const frost = coldDamage(player, moment("frost"));
    expect(frost).toBeCloseTo(COLD_DAMAGE_PER_SECOND * 2);
    player.hasCoat = true;
    expect(coldDamage(player, moment("frost"))).toBeCloseTo(frost / 2);
  });
  test("fog shortens the sight of enemies", () => {
    expect(sightShare(moment("fog"))).toBeLessThan(1);
    expect(sightShare(moment("frost"))).toBe(1);
  });
  test("a blood moon doubles the pelts", () => {
    expect(lootOf({ kind: "bear" }, moment("frost"))).toHaveLength(3);
    expect(lootOf({ kind: "bear" }, moment("bloodMoon"))).toHaveLength(5);
  });
});
describe("raid parties", () => {
  test("get new people as the days pass", () => {
    const kinds = (day: number, size: number) => new Set(partyOf(day, size));
    expect([...kinds(5, 2)]).toEqual(["human"]);
    expect(kinds(10, 3).has("thrower")).toBe(true);
    expect(kinds(20, 3).has("brute")).toBe(false);
    expect(kinds(25, 4).has("brute")).toBe(true);
    expect(kinds(45, 5).has("chief")).toBe(false);
    expect(kinds(50, 5).has("chief")).toBe(true);
  });
  test("keep their size", () => {
    for (const day of [1, 10, 25, 50, 99])
      for (const size of [1, 2, 6, 12])
        expect(partyOf(day, size)).toHaveLength(size);
  });
});
describe("materials", () => {
  function atTable() {
    const state = createState(SEED);
    state.nextHuntAt = Infinity;
    state.tableLogs = TABLE_LOGS;
    const sim = new Simulation(SEED, state);
    state.player.position = towards(TABLE.position, TABLE.yaw, 1.5);
    return { sim, state, player: state.player };
  }
  test("do not burn, so the fire takes the next fuel", () => {
    const { sim, state, player } = atTable();
    player.position = { x: 0, z: 3 };
    player.inventory = ["pelt", "log"];
    player.selected = 0;
    expect(sim.feedFire()).toBe(true);
    expect(player.inventory).toEqual(["pelt"]);
    expect(sim.feedFire()).toBe(false);
    expect(state.fuel).toBeGreaterThan(0);
  });
  test("four pelts make one warm coat", () => {
    const { sim, player } = atTable();
    player.bag = 2;
    player.inventory = ["pelt", "pelt", "pelt", "log", "pelt"];
    expect(sim.workshop.craft("coat", player)).toBe(true);
    expect(player.hasCoat).toBe(true);
    expect(player.inventory).toEqual(["log"]);
    player.inventory = ["pelt", "pelt", "pelt", "pelt"];
    expect(sim.workshop.craft("coat", player)).toBe(false);
    expect(player.inventory).toHaveLength(4);
  });
  test("a killed wolf leaves a pelt for one day", () => {
    const { sim, state } = atTable();
    const wolf = new Simulation(SEED).state.enemies.find(
      ({ kind }) => kind === "wolf",
    )!;
    state.enemies.push(wolf);
    sim.hitEnemy(wolf, 999);
    expect(state.drops.map(({ kind }) => kind)).toEqual(["pelt"]);
    state.elapsed += DAY_SECONDS;
    sim.step(1 / 60);
    expect(state.drops).toEqual([]);
  });
});
