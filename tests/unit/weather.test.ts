import { describe, expect, test } from "bun:test";
import { CONFIG } from "../../src/config";
import {
  COLD_DAMAGE_PER_SECOND,
  DAY_SECONDS,
  DAYLIGHT_SECONDS,
  NIGHT_SECONDS,
} from "../../src/domain/constants";
import { createState, fireRadius, isNight } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import type { State } from "../../src/domain/types";
import {
  fuelBurnRate,
  isStormy,
  stormOfDay,
  stormStrength,
} from "../../src/domain/weather";
const { storms } = CONFIG;
const SEED = 42;
const DAYS = Array.from({ length: 400 }, (_, i) => i + 1);
/** The first day whose storm is over before the night. */
const stormyDay = DAYS.find(
  (day) => (stormOfDay(SEED, day)?.end ?? Infinity) < DAYLIGHT_SECONDS,
)!;
const storm = stormOfDay(SEED, stormyDay)!;
const dawn = (stormyDay - 1) * DAY_SECONDS;
const height = dawn + (storm.start + storm.end) / 2;
function world(changes: Partial<State>) {
  const state = createState(SEED);
  Object.assign(state, { nextHuntAt: Infinity, enemies: [] }, changes);
  const sim = new Simulation(SEED, state);
  const run = (seconds: number) => {
    for (let second = 0; second < seconds; second++) sim.step(1);
  };
  return { state, sim, run };
}
describe("storms", () => {
  test("come on some days, never on the first, and end on the same day", () => {
    const found = DAYS.map((day) => stormOfDay(SEED, day));
    expect(found[0]).toBeNull();
    const share = found.filter(Boolean).length / DAYS.length;
    expect(Math.abs(share - storms.chancePerDay)).toBeLessThan(0.1);
    for (const each of found) {
      if (!each) continue;
      const length = each.end - each.start;
      expect(each.start).toBeGreaterThanOrEqual(0);
      expect(each.end).toBeLessThanOrEqual(DAY_SECONDS);
      expect(length).toBeGreaterThanOrEqual(storms.seconds[0]);
      expect(length).toBeLessThanOrEqual(storms.seconds[1]);
    }
  });
  test("are the same for everybody in the same forest", () => {
    expect(stormOfDay(SEED, stormyDay)).toEqual(storm);
    expect(DAYS.map((day) => stormOfDay(7, day))).not.toEqual(
      DAYS.map((day) => stormOfDay(8, day)),
    );
  });
  test("rise and calm down slowly", () => {
    const at = (hour: number) =>
      stormStrength({ seed: SEED, elapsed: dawn + hour });
    expect(at(storm.start - 0.1)).toBe(0);
    expect(at(storm.start + storms.riseSeconds / 2)).toBeCloseTo(0.5, 5);
    expect(stormStrength({ seed: SEED, elapsed: height })).toBe(1);
    expect(at(storm.end + 0.1)).toBe(0);
  });
  test("burn the fuel faster, so the safe zone shrinks faster", () => {
    const calm = world({ elapsed: 10, fuel: 300 });
    const stormy = world({ elapsed: height, fuel: 300 });
    calm.run(10);
    stormy.run(10);
    expect(calm.state.fuel).toBeCloseTo(290, 5);
    expect(stormy.state.fuel).toBeCloseTo(300 - 10 * storms.fuelBurnRate, 5);
    expect(stormy.sim.radius).toBeLessThan(fireRadius(calm.state.fuel));
    expect(fuelBurnRate({ seed: SEED, elapsed: 10 })).toBe(1);
  });
  test("are announced once at the start and once at the end", () => {
    const { sim, run } = world({ elapsed: dawn + storm.start - 2, fuel: 900 });
    const heard: string[] = [];
    for (let i = 0; i < storm.end - storm.start + 5; i++) {
      run(1);
      heard.push(...sim.events.splice(0).map(({ message }) => message));
    }
    expect(heard.filter((text) => text.includes("Kyla audra"))).toHaveLength(1);
    expect(heard.filter((text) => text.includes("nurimo"))).toHaveLength(1);
  });
});
describe("cold", () => {
  test("does not hurt on a calm day without a fire", () => {
    const { state, run } = world({ elapsed: 5 });
    run(60);
    expect(state.player.hp).toBe(100);
  });
  test("takes health slowly at night without a fire", () => {
    const { state, sim, run } = world({ elapsed: DAYLIGHT_SECONDS + 1 });
    run(10);
    expect(state.player.hp).toBeCloseTo(100 - 10 * COLD_DAMAGE_PER_SECOND, 5);
    expect(sim.events).toHaveLength(0);
  });
  test("comes with a storm by day", () => {
    const { state, run } = world({ elapsed: height });
    expect(isNight(state.elapsed)).toBe(false);
    run(5);
    expect(state.player.hp).toBeCloseTo(100 - 5 * COLD_DAMAGE_PER_SECOND, 5);
  });
  test("spares a player at night only inside the ring of the fire", () => {
    const healthAt = (x: number) => {
      const { state, run } = world({
        elapsed: DAYLIGHT_SECONDS + 1,
        fuel: 600,
      });
      state.player.position = { x, z: 0 };
      state.player.hp = 90;
      run(10);
      return state.player.hp;
    };
    const ring = fireRadius(600 - 10);
    expect(healthAt(ring - 0.1)).toBeGreaterThan(90);
    expect(healthAt(ring + 0.5)).toBeCloseTo(
      90 - 10 * COLD_DAMAGE_PER_SECOND,
      5,
    );
  });
  test("does not come with a storm by day while the fire burns", () => {
    const { state, run } = world({ elapsed: height, fuel: 600 });
    state.player.position = { x: 150, z: 0 };
    run(5);
    expect(isStormy(state)).toBe(true);
    expect(state.player.hp).toBe(100);
  });
  test("one night does not kill a healthy player, but the cold can kill", () => {
    expect(NIGHT_SECONDS * COLD_DAMAGE_PER_SECOND).toBeLessThan(70);
    const { state, run } = world({ elapsed: DAYLIGHT_SECONDS + 1 });
    state.player.hp = 1;
    run(4);
    expect(state.dead).toBe(true);
  });
  test("is announced at nightfall", () => {
    const { sim, run } = world({ elapsed: DAYLIGHT_SECONDS - 1 });
    run(2);
    expect(sim.events.map(({ message }) => message).join()).toContain("Šalta");
  });
});
