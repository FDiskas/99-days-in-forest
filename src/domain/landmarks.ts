import { distance, heightAt, polar, rng, towards } from "./math";
import type {
  Chest,
  EnemyKind,
  Landmark,
  LandmarkKind,
  Level,
  Loot,
  Obstacle,
  Resource,
  Vec2,
} from "./types";
/** No tree, chest or structure stands closer than this to the middle of a landmark. */
export const CLEARING_RADIUS = 9;
/** Who comes this close has found the place. */
export const DISCOVERY_DISTANCE = 17;
/** A box of a landmark. `across` is the left side and `along` the front of the place. */
export type Solid = {
  across: number;
  along: number;
  halfWidth: number;
  halfDepth: number;
  height: number;
};
type Spot = readonly [across: number, along: number];
type Guard = { kind: EnemyKind; level: Level };
type Plan = {
  kind: LandmarkKind;
  /** Metres from the campfire: [nearest, furthest]. */
  range: readonly [number, number];
  solids: Solid[];
  /** The first chest holds a part of the radio, the second one a good tool. */
  chests: readonly [Spot, Spot];
  reward: Loot;
  guards: Guard[];
};
const STONE_RING = 5;
const STONES = 9;
/** The stone at the front is missing, so that the circle has an entrance. */
const stoneRing = (): Solid[] =>
  Array.from({ length: STONES - 1 }, (_, i) => {
    const { x, z } = polar(STONE_RING, ((i + 1) * Math.PI * 2) / STONES);
    return { across: x, along: z, halfWidth: 0.5, halfDepth: 0.5, height: 2.4 };
  });
const box = (
  [across, along]: Spot,
  [halfWidth, halfDepth]: Spot,
  height: number,
): Solid => ({ across, along, halfWidth, halfDepth, height });
const upgrade = (tool: "axe" | "spear" | "bag", level: Level): Loot => ({
  kind: "upgrade",
  tool,
  level,
});
/** From the nearest place to the furthest one. Better tools lie further away. */
const PLANS: Plan[] = [
  {
    kind: "cabin",
    range: [85, 115],
    solids: [box([0, 0], [2.3, 1.7], 2.5)],
    chests: [
      [-1.5, 2.6],
      [1.5, 2.6],
    ],
    reward: upgrade("bag", 2),
    guards: [],
  },
  {
    kind: "wreck",
    range: [125, 160],
    solids: [box([0, 0], [1.05, 2.7], 1.9)],
    chests: [
      [0, -3.7],
      [2.1, 0.4],
    ],
    reward: upgrade("axe", 2),
    guards: [],
  },
  {
    kind: "stones",
    range: [172, 205],
    solids: stoneRing(),
    chests: [
      [-1, 0],
      [1, 0],
    ],
    reward: upgrade("spear", 2),
    guards: [{ kind: "alpha", level: 2 }],
  },
  {
    kind: "camp",
    range: [215, 250],
    solids: [
      box([-3.3, -0.6], [1.3, 1.5], 1.7),
      box([3.3, -0.6], [1.3, 1.5], 1.7),
    ],
    chests: [
      [-1, -2.6],
      [1, -2.6],
    ],
    reward: upgrade("bag", 3),
    guards: [
      { kind: "human", level: 2 },
      { kind: "human", level: 1 },
      { kind: "thrower", level: 1 },
    ],
  },
  {
    kind: "cave",
    range: [258, 290],
    solids: [
      box([0, -2.2], [3.2, 2.2], 3),
      box([-2.4, 1.2], [0.9, 1.3], 2.4),
      box([2.4, 1.2], [0.9, 1.3], 2.4),
    ],
    chests: [
      [0, 0.7],
      [-4.4, 1.6],
    ],
    reward: upgrade("axe", 3),
    guards: [{ kind: "bear", level: 1 }],
  },
  {
    kind: "plane",
    range: [298, 332],
    solids: [box([0, 0], [0.95, 4.2], 2), box([-3.2, 0.5], [2.4, 0.8], 1.1)],
    chests: [
      [2.2, 1.2],
      [-1.9, -2.6],
    ],
    reward: upgrade("spear", 3),
    guards: [
      { kind: "wolf", level: 3 },
      { kind: "wolf", level: 2 },
    ],
  },
  {
    kind: "mast",
    range: [342, 375],
    solids: [box([0, 0], [0.9, 0.9], 11), box([3.3, 0], [1.1, 1.1], 2.2)],
    chests: [
      [0, 2.2],
      [1.7, 2.4],
    ],
    reward: { kind: "resource", resource: "gas" },
    guards: [
      { kind: "brute", level: 1 },
      { kind: "human", level: 2 },
    ],
  },
];
export const LANDMARK_COUNT = PLANS.length;
const planOf = ({ kind }: Pick<Landmark, "kind">) =>
  PLANS.find((plan) => plan.kind === kind)!;
export const solidsOf = (landmark: Pick<Landmark, "kind">) =>
  planOf(landmark).solids;
/** A point of the landmark on the map. */
export const placeIn = (
  { position, yaw }: Pick<Landmark, "position" | "yaw">,
  across: number,
  along: number,
) => towards(towards(position, yaw + Math.PI / 2, across), yaw, along);
/** Round shapes that cover the solids, for enemies who walk around them. */
export function obstaclesOf(landmark: Landmark): Obstacle[] {
  return solidsOf(landmark).flatMap((solid) => {
    const { across, along, halfWidth, halfDepth } = solid;
    const thick = Math.min(halfWidth, halfDepth);
    const free = Math.max(halfWidth, halfDepth) - thick;
    const count = Math.ceil(free / thick) + 1;
    return Array.from({ length: count }, (_, i) => {
      const shift = count > 1 ? free * ((2 * i) / (count - 1) - 1) : 0;
      const [x, z] = halfWidth > halfDepth ? [shift, 0] : [0, shift];
      return {
        position: placeIn(landmark, across + x, along + z),
        radius: thick,
      };
    });
  });
}
const TRIES = 60;
const LARGEST_TURN = 0.3;
const MARGIN = 2;
/** The largest difference in height between the middle and the edge of a place. */
function unevenness(place: Vec2, seed: number) {
  const middle = heightAt(place.x, place.z, seed);
  const edge = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const { x, z } = towards(place, (i * Math.PI) / 4, 5);
    return Math.abs(heightAt(x, z, seed) - middle);
  });
  return Math.max(...edge);
}
type Neighbours = { chests: Chest[]; resources: Resource[] };
/** Every forest has all landmarks, in all directions and on the flattest ground nearby. */
export function createLandmarks(
  seed: number,
  { chests, resources }: Neighbours,
): Landmark[] {
  const random = rng(seed ^ 0x7a11d);
  const things = [...chests, ...resources];
  const isFree = (place: Vec2) =>
    things.every(
      ({ position }) => distance(position, place) > CLEARING_RADIUS + MARGIN,
    );
  const turn = random() * Math.PI * 2;
  // Steps of three places keep neighbours in the list far apart in the forest.
  return PLANS.map(({ kind, range: [nearest, furthest] }, i) => {
    const bearing =
      turn + (((i * 3) % PLANS.length) * Math.PI * 2) / PLANS.length;
    const candidates = Array.from({ length: TRIES }, () =>
      polar(
        nearest + random() * (furthest - nearest),
        bearing + (random() * 2 - 1) * LARGEST_TURN,
      ),
    );
    const free = candidates.filter(isFree);
    const [position] = (free.length ? free : candidates).sort(
      (a, b) => unevenness(a, seed) - unevenness(b, seed),
    );
    const { x, z } = position!;
    return { id: "L" + i, kind, position: { x, z }, yaw: Math.atan2(-x, -z) };
  });
}
export const chestsOf = (landmark: Landmark): Chest[] => {
  const { chests, reward } = planOf(landmark);
  const loot: Loot[] = [{ kind: "resource", resource: "part" }, reward];
  return chests.map(([across, along], i) => ({
    id: `${landmark.id}${i}`,
    position: placeIn(landmark, across, along),
    loot: loot[i]!,
  }));
};
export const isInClearing = (landmarks: Landmark[], place: Vec2, margin = 0) =>
  landmarks.some(
    ({ position }) => distance(position, place) < CLEARING_RADIUS + margin,
  );
const GUARD_DISTANCE = 6.5;
/** Who waits at the place, and where. */
export const guardsOf = (landmark: Landmark) =>
  planOf(landmark).guards.map((guard, i) => {
    const around = landmark.yaw + (i - 0.5) * 0.8;
    const position = towards(landmark.position, around, GUARD_DISTANCE);
    return { ...guard, position };
  });
