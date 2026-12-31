import { describe, expect, test } from "bun:test";
import { CONFIG } from "../../src/config";
import {
  DAY_SECONDS,
  DAYLIGHT_SECONDS,
  RADIO_PARTS,
} from "../../src/domain/constants";
import { threatOf } from "../../src/domain/forecast";
import { createState } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import { objectiveOf, SIEGE_WAVES } from "../../src/domain/story";
import { RADIO } from "../../src/domain/structures";
import { causeOfDeath, nextGoal, talliesOf } from "../../src/domain/summary";
import type { State } from "../../src/domain/types";
const TICK = 1 / 60;
const { firstCallDay, lastDay, waveSeconds } = CONFIG.finale;
const morningOf = (day: number) => (day - 1) * DAY_SECONDS + 1;
const duskOf = (day: number) =>
  (day - 1) * DAY_SECONDS + DAYLIGHT_SECONDS - TICK;
function game(changes: Partial<State> = {}) {
  const state = { ...createState(42), nextHuntAt: Infinity, ...changes };
  const sim = new Simulation(42, state);
  state.player.position = { ...RADIO.position, z: RADIO.position.z + 1.6 };
  state.player.hp = 1e9;
  state.leftoverDay = Infinity;
  return { sim, state, player: state.player };
}
const run = (sim: Simulation, seconds: number) => {
  for (let t = 0; t < seconds; t += TICK) sim.step(TICK);
};
describe("the radio", () => {
  test("takes one part after the other", () => {
    const { sim, state, player } = game();
    player.inventory = ["log", "part", "part"];
    sim.interact({ kind: "radio" });
    expect(state.radioParts).toBe(1);
    expect(player.inventory).toEqual(["log", "part"]);
  });
  test("needs parts from the forest", () => {
    const { sim, state } = game();
    sim.interact({ kind: "radio" });
    expect(state.radioParts).toBe(0);
    expect(sim.events.at(-1)?.message).toContain("Radijas sugedęs");
  });
  test("is the target of a player who looks at it", () => {
    const { sim, player } = game();
    player.yaw = Math.PI;
    expect(sim.target()).toEqual({ kind: "radio" });
  });
  test.each([
    [firstCallDay - 1, 0],
    [firstCallDay, firstCallDay + 1],
  ])("a call on day %i sets the siege day to %i", (day, siegeDay) => {
    const { sim, state } = game({
      radioParts: RADIO_PARTS,
      elapsed: morningOf(day),
    });
    sim.interact({ kind: "radio" });
    expect(state.siegeDay).toBe(siegeDay);
  });
  test("a second call changes nothing", () => {
    const { sim, state } = game({
      radioParts: RADIO_PARTS,
      elapsed: morningOf(40),
    });
    sim.interact({ kind: "radio" });
    state.elapsed = morningOf(41);
    sim.interact({ kind: "radio" });
    expect(state.siegeDay).toBe(41);
  });
});
describe("the siege", () => {
  const siege = (day = 41) =>
    game({ siegeDay: day, radioParts: RADIO_PARTS, elapsed: duskOf(day) });
  test("comes in waves, and a chief leads the last one", () => {
    const { sim, state } = siege();
    run(sim, waveSeconds[0]! + 0.5);
    expect(state.siegeWaves).toBe(1);
    expect(state.enemies.some(({ kind }) => kind === "chief")).toBe(false);
    run(sim, waveSeconds.at(-1)! - waveSeconds[0]!);
    expect(state.siegeWaves).toBe(SIEGE_WAVES);
    expect(state.enemies.filter(({ kind }) => kind === "chief")).toHaveLength(
      1,
    );
  });
  test("replaces the usual raid of that night", () => {
    const { sim, state } = siege(45);
    run(sim, waveSeconds[0]! - 0.5);
    expect(state.enemies).toEqual([]);
    expect(threatOf(state, 45)).toBe("siege");
  });
  test("ends at dawn with the rescue, and the raiders give up", () => {
    const { sim, state } = siege();
    run(sim, waveSeconds[0]! + 1);
    state.siegeWaves = SIEGE_WAVES;
    state.elapsed = morningOf(42);
    sim.step(TICK);
    expect(state.isRescued).toBe(true);
    expect(state.enemies.some(({ raid }) => raid)).toBe(false);
    expect(objectiveOf(state, state.player)).toBeNull();
  });
  test("comes on the last night without a call, and only once", () => {
    const { sim, state } = game({ elapsed: morningOf(lastDay) });
    sim.step(TICK);
    expect(state.siegeDay).toBe(lastDay);
    state.elapsed = morningOf(lastDay + 1);
    sim.step(TICK);
    expect(state.isRescued).toBe(true);
    expect(threatOf(state, lastDay + 1)).not.toBe("siege");
  });
});
describe("words for the player", () => {
  test("the objective follows the story", () => {
    const { state, player } = game();
    expect(objectiveOf(state, player)).toContain(`0/${RADIO_PARTS}`);
    player.inventory = ["part"];
    expect(objectiveOf(state, player)).toContain("Įdėk");
    state.radioParts = RADIO_PARTS;
    expect(objectiveOf(state, player)).toContain(String(firstCallDay));
    state.elapsed = morningOf(firstCallDay);
    expect(objectiveOf(state, player)).toContain("Kviesk");
    state.siegeDay = firstCallDay + 1;
    expect(objectiveOf(state, player)).toContain("Ruoškis");
    state.elapsed = duskOf(firstCallDay + 1) + 1;
    expect(objectiveOf(state, player)).toContain("Išgyvenk");
  });
  test("the last screen names the cause and the deeds", () => {
    const { state, player } = game();
    expect(causeOfDeath({ harm: "cold" })).toContain("šaltis");
    expect(causeOfDeath({ harm: "bear" })).toContain("meška");
    player.deeds = { kills: 3, trees: 4, metres: 1540 };
    expect(talliesOf(state).map(({ value }) => value)).toEqual([
      "3",
      "4",
      "1,5 km",
      "0/7",
    ]);
  });
  test("the next goal is the first one that was missed", () => {
    const { state } = game({ elapsed: morningOf(6) });
    expect(nextGoal(state, 9)).toContain("gamybos stalą");
    state.tableLogs = 99;
    expect(nextGoal(state, 9)).toContain("dūmų");
    state.foundLandmarks = ["L0"];
    expect(nextGoal(state, 9)).toContain("4 d.");
    expect(nextGoal(state, 5)).toContain("radiją");
  });
});
