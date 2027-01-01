import { describe, expect, test } from "bun:test";
import { CONFIG } from "../../src/config";
import {
  DAY_SECONDS,
  DAYLIGHT_SECONDS,
  MAX_HP,
  PREDATOR_SPAWN_DISTANCE,
  WORLD_RADIUS,
} from "../../src/domain/constants";
import { distance, polar, radius } from "../../src/domain/math";
import { activePlayers, MAX_PLAYERS } from "../../src/domain/players";
import { createPlayer, createState, fireRadius } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import { updateSpawns } from "../../src/domain/spawns";
import type { State, Vec2 } from "../../src/domain/types";
const TICK = 1 / 60;
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const SECOND_NIGHT = DAY_SECONDS + DAYLIGHT_SECONDS + 1;
const LATE_NIGHT = 30 * DAY_SECONDS + DAYLIGHT_SECONDS + 1;
/** A night without raids and scouts, in which the next pack is due at once. */
function huntingNight(seed: number, places: Vec2[], elapsed = LATE_NIGHT) {
  const state = createState(seed);
  const day = Math.floor(elapsed / DAY_SECONDS) + 1;
  Object.assign(state, { elapsed, nextHuntAt: elapsed });
  state.raidDay = state.scoutDay = state.warnDay = state.leftoverDay = day;
  places.forEach((position, i) => {
    const player = i ? createPlayer("P" + (i + 1), "Ona") : state.player;
    player.position = position;
    if (i) state.companions.push(player);
  });
  return state;
}
const hunt = (state: State) =>
  updateSpawns({ state, cues: [], notify: () => {} });
const nearestGap = ({ enemies, ...state }: State) =>
  Math.min(
    ...enemies.flatMap((enemy) =>
      activePlayers(state).map((player) =>
        distance(enemy.position, player.position),
      ),
    ),
  );
describe("predators appear far from everybody", () => {
  test("in a new forest", () => {
    for (const seed of SEEDS) {
      const { state } = new Simulation(seed);
      const roaming = state.enemies.filter(({ lair }) => !lair);
      expect(roaming).toHaveLength(32);
      expect(state.enemies.length - roaming.length).toBe(9);
      for (const { position } of state.enemies) {
        expect(radius(position)).toBeLessThan(WORLD_RADIUS);
        for (let i = 0; i < MAX_PLAYERS; i++)
          expect(
            distance(position, polar(5, (i * Math.PI * 2) / MAX_PLAYERS)),
          ).toBeGreaterThanOrEqual(PREDATOR_SPAWN_DISTANCE);
      }
    }
  });
  test.each([
    ["in the camp", [{ x: 0, z: 5 }]],
    ["at the edge of the world", [{ x: WORLD_RADIUS - 2, z: 0 }]],
    [
      "in a scattered team",
      [
        { x: 0, z: 0 },
        { x: 120, z: 40 },
        { x: -200, z: 0 },
      ],
    ],
  ])("when the players are %s", (_, places) => {
    for (const seed of SEEDS) {
      const state = huntingNight(seed, places);
      hunt(state);
      expect(state.enemies.length).toBeGreaterThan(0);
      expect(nearestGap(state)).toBeGreaterThanOrEqual(PREDATOR_SPAWN_DISTANCE);
      for (const { position } of state.enemies)
        expect(radius(position)).toBeLessThan(WORLD_RADIUS - 2);
    }
  });
  test("no pack comes for a player whom fallen friends surround", () => {
    const around = [0, 1, 2].map((i) => polar(130, (i * Math.PI * 2) / 3));
    for (const seed of SEEDS) {
      const state = huntingNight(seed, [{ x: 0, z: 0 }, ...around]);
      for (const friend of state.companions) friend.condition = "down";
      hunt(state);
      expect(state.enemies).toEqual([]);
    }
  });
});
describe("hunters find their prey", () => {
  function follow(state: State, seconds: number) {
    const sim = new Simulation(state.seed, state);
    state.player.hp = 1e6;
    sim.step(TICK);
    state.nextHuntAt = Infinity;
    for (let t = 0; t < seconds; t += TICK) sim.step(TICK);
    return state.enemies.filter(({ hunter }) => hunter);
  }
  test("a pack reaches a player in the dark forest", () => {
    const state = huntingNight(42, [{ x: 0, z: 60 }], SECOND_NIGHT);
    expect(follow(state, 50).length).toBeGreaterThan(0);
    expect(state.player.hp).toBeLessThan(1e6 - 10);
  });
  test("a pack comes to the campfire and stays outside the light", () => {
    const state = huntingNight(42, [{ x: 0, z: 4 }], SECOND_NIGHT);
    state.fuel = 600;
    const [hunter] = follow(state, 60);
    expect(radius(hunter!.position)).toBeLessThan(
      fireRadius(state.fuel) + CONFIG.fire.animalGap + 10,
    );
    expect(state.player.hp).toBe(MAX_HP);
  });
  test("the first nights near the camp bring only weak wolves", () => {
    const state = huntingNight(42, [{ x: 0, z: 60 }], SECOND_NIGHT);
    hunt(state);
    expect(state.enemies.map(({ level }) => level)).toEqual([1]);
  });
});
