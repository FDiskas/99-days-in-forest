import { describe, expect, test } from "bun:test";
import {
  PREDATOR_SPAWN_DISTANCE,
  RADIO_PARTS,
  WORLD_RADIUS,
} from "../../src/domain/constants";
import {
  CLEARING_RADIUS,
  DISCOVERY_DISTANCE,
  LANDMARK_COUNT,
  obstaclesOf,
  solidsOf,
} from "../../src/domain/landmarks";
import { distance, heightAt, radius } from "../../src/domain/math";
import { createState } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import { generateWorld } from "../../src/domain/world";
import type { State } from "../../src/domain/types";
const SEEDS = Array.from({ length: 25 }, (_, i) => i * 7919 + 1);
const TICK = 1 / 60;
const PLAYER_REACH = 3.7;
function quietForest(changes: Partial<State> = {}) {
  const state = { ...createState(42), nextHuntAt: Infinity, ...changes };
  return new Simulation(42, state);
}
describe("landmarks of a forest", () => {
  test("the same seed gives the same places", () => {
    expect(generateWorld(5).landmarks).toEqual(generateWorld(5).landmarks);
  });
  test("every forest has all of them, inside the world and far from each other", () => {
    for (const seed of SEEDS) {
      const { landmarks } = generateWorld(seed);
      expect(new Set(landmarks.map(({ kind }) => kind)).size).toBe(
        LANDMARK_COUNT,
      );
      for (const one of landmarks) {
        expect(radius(one.position) + CLEARING_RADIUS).toBeLessThan(
          WORLD_RADIUS,
        );
        for (const other of landmarks)
          if (one !== other)
            expect(distance(one.position, other.position)).toBeGreaterThan(40);
      }
    }
  });
  test("no tree stands in a clearing", () => {
    for (const seed of SEEDS) {
      const { landmarks, trees } = generateWorld(seed);
      for (const { position } of landmarks)
        expect(
          trees.some((t) => distance(t.position, position) < CLEARING_RADIUS),
        ).toBe(false);
    }
  });
  test("the ground is flat enough to walk into every place", () => {
    for (const seed of SEEDS)
      for (const { position } of generateWorld(seed).landmarks) {
        const { x, z } = position;
        const rise = heightAt(x + 5, z, seed) - heightAt(x, z, seed);
        expect(Math.abs(rise)).toBeLessThan(3.5);
      }
  });
  test("there are more parts than the radio needs", () => {
    const parts = generateWorld(7).chests.filter(
      ({ loot }) => loot.kind === "resource" && loot.resource === "part",
    );
    expect(parts).toHaveLength(LANDMARK_COUNT);
    expect(parts.length).toBeGreaterThan(RADIO_PARTS);
  });
  test("a player can reach every chest around the walls", () => {
    const { landmarks, chests } = generateWorld(7);
    for (const landmark of landmarks) {
      const walls = obstaclesOf(landmark);
      const own = chests.filter(({ id }) => id.startsWith(landmark.id));
      expect(own).toHaveLength(2);
      for (const { position } of own) {
        const isFree = Array.from({ length: 24 }, (_, i) => {
          const angle = (i * Math.PI) / 12;
          const x = position.x + Math.sin(angle) * (PLAYER_REACH - 1.8);
          const z = position.z + Math.cos(angle) * (PLAYER_REACH - 1.8);
          return walls.every(
            (wall) => distance(wall.position, { x, z }) > wall.radius + 0.35,
          );
        });
        expect(isFree).toContain(true);
      }
    }
  });
  test("round obstacles cover the length of every wall", () => {
    const [landmark] = generateWorld(7).landmarks;
    const [solid] = solidsOf(landmark!);
    const furthest = Math.max(
      ...obstaclesOf(landmark!).map(
        (o) => distance(o.position, landmark!.position) + o.radius,
      ),
    );
    expect(furthest).toBeCloseTo(
      Math.max(solid!.halfWidth, solid!.halfDepth),
      5,
    );
  });
});
describe("discovery", () => {
  test("a place is found once, and everybody hears about it", () => {
    const sim = quietForest();
    const [place] = sim.world.landmarks;
    sim.state.player.position = { ...place!.position };
    sim.step(TICK);
    sim.step(TICK);
    expect(sim.state.foundLandmarks).toEqual([place!.id]);
    expect(sim.events.map(({ message }) => message)).toEqual([
      `Rasta vieta: Medžiotojo trobelė (1/${LANDMARK_COUNT})`,
    ]);
  });
  test("a place out of sight stays unknown", () => {
    const sim = quietForest();
    const { x, z } = sim.world.landmarks[0]!.position;
    sim.state.player.position = { x: x + DISCOVERY_DISTANCE + 1, z };
    sim.step(TICK);
    expect(sim.state.foundLandmarks).toEqual([]);
  });
});
describe("guards", () => {
  const guardsIn = ({ state }: Simulation) =>
    state.enemies.filter(({ lair }) => lair);
  test("stay near their place when nobody comes", () => {
    const sim = new Simulation(42);
    sim.state.nextHuntAt = Infinity;
    sim.state.player.hp = 1e6;
    for (let t = 0; t < 90; t += TICK) sim.step(TICK);
    for (const { position, lair } of guardsIn(sim))
      expect(distance(position, lair!)).toBeLessThan(14);
  });
  test("come to a forest that was saved before the landmarks", () => {
    const sim = quietForest({ needsGuards: true });
    expect(guardsIn(sim)).toHaveLength(9);
    expect(sim.state.needsGuards).toBeUndefined();
  });
  test("do not appear next to a player who already stands there", () => {
    const camp = generateWorld(42).landmarks.find((l) => l.kind === "camp")!;
    const state = createState(42);
    state.needsGuards = true;
    state.player.position = { ...camp.position };
    const sim = new Simulation(42, state);
    expect(guardsIn(sim)).not.toHaveLength(0);
    for (const { position } of guardsIn(sim))
      expect(distance(position, camp.position)).toBeGreaterThanOrEqual(
        PREDATOR_SPAWN_DISTANCE,
      );
  });
});
