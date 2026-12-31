import { PLANTED_TREE_HP, WORLD_RADIUS } from "./constants";
import { isSameLevel } from "./climbing";
import { isFenceBetween } from "./gates";
import { CLEARING_RADIUS, isInClearing, obstaclesOf } from "./landmarks";
import { angleDelta, angleTo, bound, distance, radius, towards } from "./math";
import { standingPlayers } from "./players";
import { gapBetween, gapToPoint, type Segment } from "./segments";
import {
  FENCE_LENGTH,
  fenceLine,
  GRINDER,
  isFencing,
  isInside,
  outlineOf,
  RADIO,
  TABLE,
  towerBox,
  wallsOf,
} from "./structures";
import type {
  GeneratedWorld,
  Landmark,
  Player,
  State,
  Structure,
  StructureKind,
  Tree,
  Vec2,
} from "./types";
import type { Grid } from "./world";
/** Where a structure would stand. */
export type Site = Omit<Structure, "id">;
export type Surroundings = {
  state: State;
  world: GeneratedWorld;
  trees: Grid<Tree>;
};
const DISTANCE_AHEAD: Record<StructureKind, number> = {
  fence: 2.4,
  torch: 1.6,
  tower: 3.6,
  gate: 2.4,
  trap: 1.8,
  bell: 1.8,
};
/** A new fence joins an old one when their ends are this close. */
const SNAP_DISTANCE = 1;
/** Places are rounded to centimetres, so a gap is not exactly as long as a fence. */
const GAP_TOLERANCE = 0.1;
/** Players return at dawn around the fire, so this ground stays free. */
const CAMP_RADIUS: Record<StructureKind, number> = {
  fence: 6.2,
  torch: 2.2,
  tower: 6.2,
  gate: 6.2,
  trap: 6.2,
  bell: 2.2,
};
const TRUNK_RADIUS = 0.45;
const CHEST_RADIUS = 0.9;
const PERSON_RADIUS = 0.5;
const WORKSHOP_GAP = 0.6;
const STRUCTURE_GAP = 0.12;
/** Joined fences touch at their ends, so the ends do not count as a collision. */
const FENCE_END = 0.25;
/** Free ground that a seed needs around it. */
const SEED_SPACE = 2;
const EDGE_OF_WORLD = 4;
const SEARCH_RADIUS = 5;
const CRATE_DISTANCE = 1.5;
/** Half of a crate and a little air around it. */
const CRATE_RADIUS = 0.45;
const FIRE_STONES = 1.6;
/** Straight ahead first, then more and more to the sides. */
const CRATE_TURNS = [0, 0.65, -0.65, 1.3, -1.3, 1.95, -1.95, 2.6, -2.6];
const ORIGIN: Vec2 = { x: 0, z: 0 };
const round = (value: number, digits: number) =>
  Math.round(value * 10 ** digits) / 10 ** digits;
const centimetres = ({ x, z }: Vec2): Vec2 => ({
  x: round(x, 2),
  z: round(z, 2),
});
const middleOf = ({ a, b }: Segment): Vec2 => ({
  x: (a.x + b.x) / 2,
  z: (a.z + b.z) / 2,
});
/** The hole that a dismantled fence has left. A new fence or gate fits exactly. */
function fitIntoGap(site: Site, lines: Segment[]): Site | null {
  const near = lines.filter((line) =>
    [line.a, line.b].some((end) => distance(end, site.position) < FENCE_LENGTH),
  );
  const gaps = near
    .flatMap((one, i) =>
      near
        .slice(i + 1)
        .flatMap((other) =>
          [one.a, one.b].flatMap((a) =>
            [other.a, other.b].map((b) => ({ a, b })),
          ),
        ),
    )
    .filter(
      (gap) =>
        Math.abs(distance(gap.a, gap.b) - FENCE_LENGTH) < GAP_TOLERANCE &&
        distance(middleOf(gap), site.position) < SNAP_DISTANCE,
    )
    .sort(
      (one, other) =>
        distance(middleOf(one), site.position) -
        distance(middleOf(other), site.position),
    );
  const [gap] = gaps;
  if (!gap) return null;
  const front = angleTo(gap.a, gap.b) - Math.PI / 2;
  const isTurned = Math.abs(angleDelta(front, site.yaw)) > Math.PI / 2;
  return {
    ...site,
    position: middleOf(gap),
    yaw: isTurned ? front + Math.PI : front,
  };
}
/** Moves a fence so that its nearest end meets the end of another fence. */
function snapToFence(site: Site, lines: Segment[]): Site {
  const { a, b } = fenceLine(site);
  const pairs = lines
    .flatMap((other) =>
      [a, b].flatMap((own) =>
        [other.a, other.b].map((end) => ({
          gap: distance(own, end),
          shift: { x: end.x - own.x, z: end.z - own.z },
        })),
      ),
    )
    .sort((one, other) => one.gap - other.gap);
  const [nearest] = pairs;
  if (!nearest || nearest.gap > SNAP_DISTANCE) return site;
  const { x, z } = site.position;
  return {
    ...site,
    position: { x: x + nearest.shift.x, z: z + nearest.shift.z },
  };
}
/** The place in front of the player. The preview and the rules share it. */
export function siteFor(
  { position, yaw }: Pick<Player, "position" | "yaw">,
  kind: StructureKind,
  structures: Structure[],
): Site {
  const turned = yaw + Math.PI;
  const site: Site = {
    kind,
    position: centimetres(towards(position, yaw, DISTANCE_AHEAD[kind])),
    yaw: round(Math.atan2(Math.sin(turned), Math.cos(turned)), 3),
  };
  if (!isFencing(site)) return site;
  const lines = structures.filter(isFencing).map(fenceLine);
  return fitIntoGap(site, lines) ?? snapToFence(site, lines);
}
/** The distance from a site to a point. Zero inside a tower. */
function gapTo(site: Site, point: Vec2) {
  if (site.kind === "tower" && isInside(towerBox(site), point)) return 0;
  return Math.min(...outlineOf(site).map((line) => gapToPoint(point, line)));
}
const shortened = ({ a, b }: Segment): Segment => {
  const share = FENCE_END / distance(a, b);
  const between = (from: Vec2, to: Vec2) => ({
    x: from.x + (to.x - from.x) * share,
    z: from.z + (to.z - from.z) * share,
  });
  return { a: between(a, b), b: between(b, a) };
};
function collides(site: Site, other: Structure) {
  const areFences = isFencing(site) && isFencing(other);
  const lines = areFences ? [shortened(fenceLine(site))] : outlineOf(site);
  return (
    lines.some((line) =>
      outlineOf(other).some((wall) => gapBetween(line, wall) < STRUCTURE_GAP),
    ) ||
    gapTo(site, other.position) === 0 ||
    gapTo(other, site.position) === 0
  );
}
const isAtWorkshop = (site: Site) =>
  [TABLE, GRINDER, RADIO]
    .flatMap(wallsOf)
    .some((wall) =>
      outlineOf(site).some((line) => gapBetween(line, wall) < WORKSHOP_GAP),
    );
function trunksNear(point: Vec2, { state, trees }: Surroundings) {
  const trunks = trees
    .near(point, SEARCH_RADIUS)
    .filter((tree) => (state.treeHp[tree.id] ?? tree.hp) > 0);
  const seedlings = state.plants.filter(
    ({ id }) => (state.treeHp[id] ?? PLANTED_TREE_HP) > 0,
  );
  return [...trunks, ...seedlings];
}
const isInForest = (site: Site, surroundings: Surroundings) =>
  trunksNear(site.position, surroundings).some(
    ({ position }) => gapTo(site, position) < TRUNK_RADIUS,
  ) ||
  surroundings.world.chests.some((c) => gapTo(site, c.position) < CHEST_RADIUS);
const isOccupied = (site: Site, state: State) =>
  [...standingPlayers(state), ...state.enemies.filter(({ hp }) => hp > 0)].some(
    ({ position }) => gapTo(site, position) < PERSON_RADIUS,
  );
/** Tells why nothing can be built here, or null when the place is good. */
export function placementProblem(
  site: Site,
  builder: Player,
  surroundings: Surroundings,
): string | null {
  const { state } = surroundings;
  if (!isSameLevel(builder, { position: site.position, altitude: 0 }))
    return "Statyk stovėdamas ant žemės.";
  if (radius(site.position) > WORLD_RADIUS - EDGE_OF_WORLD)
    return "Čia miško pakraštys.";
  if (gapTo(site, ORIGIN) < CAMP_RADIUS[site.kind])
    return "Per arti laužo. Paeik toliau.";
  if (isAtWorkshop(site)) return "Per arti stalo, lentpjūvės ar radijo.";
  if (isInClearing(surroundings.world.landmarks, site.position))
    return "Šioje vietoje statyti negalima.";
  if (isInForest(site, surroundings)) return "Trukdo medis arba skrynia.";
  if (state.structures.some((other) => collides(site, other)))
    return "Čia jau kažkas pastatyta.";
  return isOccupied(site, state) ? "Čia kažkas stovi." : null;
}
/** Whether a player who stands at `from` can put a seed into the ground at `spot`. */
export function hasRoomForSeed(
  from: Vec2,
  spot: Vec2,
  surroundings: Surroundings,
) {
  const { state, world } = surroundings;
  return !(
    isInClearing(world.landmarks, spot) ||
    isFenceBetween(state, from, spot) ||
    state.structures.some((other) => gapTo(other, spot) < TRUNK_RADIUS) ||
    world.chests.some(
      ({ position }) => distance(position, spot) < CHEST_RADIUS + TRUNK_RADIUS,
    ) ||
    trunksNear(spot, surroundings).some(
      ({ position }) => distance(position, spot) < SEED_SPACE,
    )
  );
}
const isBlockedByLandmark = (spot: Vec2, landmarks: Landmark[]) =>
  landmarks
    .filter(({ position }) => distance(position, spot) < CLEARING_RADIUS)
    .flatMap(obstaclesOf)
    .some(
      ({ position, radius: size }) =>
        distance(position, spot) < size + CRATE_RADIUS,
    );
function hasRoomForCrate(spot: Vec2, surroundings: Surroundings) {
  const { state, world } = surroundings;
  const isNear = (gap: number) => (thing: { position: Vec2 }) =>
    distance(thing.position, spot) < gap + CRATE_RADIUS;
  return !(
    radius(spot) < FIRE_STONES + CRATE_RADIUS ||
    [TABLE, GRINDER, RADIO].some((box) => isInside(box, spot, CRATE_RADIUS)) ||
    isBlockedByLandmark(spot, world.landmarks) ||
    state.crates.some(isNear(CRATE_RADIUS)) ||
    world.chests.some(isNear(CHEST_RADIUS)) ||
    trunksNear(spot, surroundings).some(isNear(TRUNK_RADIUS)) ||
    state.structures
      .flatMap(outlineOf)
      .some((line) => gapToPoint(spot, line) < CRATE_RADIUS)
  );
}
/** Free ground around the player for a crate, on the same side of every fence. */
export function crateSpot(
  { position, yaw }: Pick<Player, "position" | "yaw">,
  surroundings: Surroundings,
): Vec2 {
  const spots = CRATE_TURNS.map((turn) =>
    centimetres(
      bound(
        towards(position, yaw + turn, CRATE_DISTANCE),
        WORLD_RADIUS - EDGE_OF_WORLD,
      ),
    ),
  ).filter((spot) => !isFenceBetween(surroundings.state, position, spot));
  return (
    spots.find((spot) => hasRoomForCrate(spot, surroundings)) ??
    spots[0] ??
    centimetres(position)
  );
}
