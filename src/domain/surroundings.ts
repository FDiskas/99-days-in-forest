import type { Surroundings } from "./barriers";
import { angleDelta, angleTo, distance, towards } from "./math";
import { fireRadius, isAnimal } from "./rules";
import type { Enemy, Obstacle, State, Tree, Vec2 } from "./types";
import type { Grid } from "./world";
/** What grows and stands in the forest. */
export type Terrain = {
  state: State;
  trees: Grid<Tree>;
  /** The walls and stones of landmarks. */
  obstacles: Grid<Obstacle>;
};
export const CAMPFIRE_BLOCK_RADIUS = 1.7;
const CAMPFIRE: Obstacle = {
  position: { x: 0, z: 0 },
  radius: CAMPFIRE_BLOCK_RADIUS,
};
const BODY_ROOM = 0.45;
const LARGEST_TRUNK_SPACE = 2;
const LARGEST_OBSTACLE = 2.7;
/** Animals on their way keep about this far from the ring of embers. */
const LIGHT_MARGIN = 0.5;
const trunkSpace = ({ scale }: Tree) => scale * 0.5 + BODY_ROOM;
/** Trunks, walls and stones that reach into a circle, with the room that a body needs. */
function solidsNear(
  point: Vec2,
  range: number,
  { trees, obstacles, state }: Terrain,
): Obstacle[] {
  const trunks = trees
    .near(point, range + LARGEST_TRUNK_SPACE)
    .filter((tree) => (state.treeHp[tree.id] ?? tree.hp) > 0)
    .map((tree) => ({ position: tree.position, radius: trunkSpace(tree) }));
  const stones = obstacles
    .near(point, range + LARGEST_OBSTACLE + BODY_ROOM)
    .map(({ position, radius }) => ({ position, radius: radius + BODY_ROOM }));
  return [...trunks, ...stones].filter(
    ({ position, radius }) => distance(position, point) < range + radius,
  );
}
/** The trunk, wall or stone at this point. */
export const trunkAt = (point: Vec2, terrain: Terrain): Obstacle | undefined =>
  solidsNear(point, 0, terrain)[0];
export function outsideTrunks(point: Vec2, terrain: Terrain) {
  const trunk = trunkAt(point, terrain);
  return trunk
    ? towards(trunk.position, angleTo(trunk.position, point), trunk.radius)
    : point;
}
/** The direction along the edge of a trunk, on the side that is closer to the wanted course. */
export function courseAround(trunk: Obstacle, from: Vec2, course: number) {
  const outwards = angleTo(trunk.position, from);
  const side = angleDelta(course, outwards) < 0 ? -1 : 1;
  return outwards + (side * Math.PI) / 2;
}
/** Animals walk around the firelight, people only around the fire itself. */
function fireFor({ kind }: Enemy, { fuel }: State): Obstacle {
  if (!isAnimal(kind) || fuel <= 0) return CAMPFIRE;
  // Whole metres: a slowly dying fire must not change the way in every moment.
  const radius = Math.ceil(fireRadius(fuel) + LIGHT_MARGIN);
  return { position: CAMPFIRE.position, radius };
}
/** Everything round that this enemy has to walk around. */
export function surroundingsOf(enemy: Enemy, terrain: Terrain): Surroundings {
  const fire = fireFor(enemy, terrain.state);
  return {
    key: String(fire.radius),
    walker: enemy,
    near: (point, range) => {
      const solids = solidsNear(point, range, terrain);
      const isFireNear = distance(fire.position, point) < range + fire.radius;
      return isFireNear ? [...solids, fire] : solids;
    },
  };
}
