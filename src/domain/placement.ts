import { PLANTED_TREE, WORLD_RADIUS } from "./constants";
import { isSameLevel } from "./climbing";
import { distance, radius, towards } from "./math";
import { standingPlayers } from "./players";
import { gapBetween, gapToPoint, type Segment } from "./segments";
import {
  fenceLine,
  GRINDER,
  isInside,
  outlineOf,
  TABLE,
  towerBox,
  wallsOf,
} from "./structures";
import type {
  GeneratedWorld,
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
};
/** A new fence joins an old one when their ends are this close. */
const SNAP_DISTANCE = 1;
/** Players return at dawn around the fire, so this ground stays free. */
const CAMP_RADIUS = { fence: 6.2, torch: 2.2, tower: 6.2 } as const;
const TRUNK_RADIUS = 0.45;
const CHEST_RADIUS = 0.9;
const PERSON_RADIUS = 0.5;
const WORKSHOP_GAP = 0.6;
const STRUCTURE_GAP = 0.12;
/** Joined fences touch at their ends, so the ends do not count as a collision. */
const FENCE_END = 0.25;
const EDGE_OF_WORLD = 4;
const SEARCH_RADIUS = 5;
const ORIGIN: Vec2 = { x: 0, z: 0 };
const round = (value: number, digits: number) =>
  Math.round(value * 10 ** digits) / 10 ** digits;
const centimetres = ({ x, z }: Vec2): Vec2 => ({
  x: round(x, 2),
  z: round(z, 2),
});
/** Moves a fence so that its nearest end meets the end of another fence. */
function snapToFence(site: Site, structures: Structure[]): Site {
  const { a, b } = fenceLine(site);
  const pairs = structures
    .filter(({ kind }) => kind === "fence")
    .map(fenceLine)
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
  return kind === "fence" ? snapToFence(site, structures) : site;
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
  const areFences = site.kind === "fence" && other.kind === "fence";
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
  [TABLE, GRINDER]
    .flatMap(wallsOf)
    .some((wall) =>
      outlineOf(site).some((line) => gapBetween(line, wall) < WORKSHOP_GAP),
    );
function isInForest(site: Site, { state, world, trees }: Surroundings) {
  const trunks = trees
    .near(site.position, SEARCH_RADIUS)
    .filter((tree) => (state.treeHp[tree.id] ?? tree.hp) > 0);
  const seedlings = state.plants.filter(
    ({ id }) => (state.treeHp[id] ?? PLANTED_TREE.hp) > 0,
  );
  return (
    [...trunks, ...seedlings].some(
      ({ position }) => gapTo(site, position) < TRUNK_RADIUS,
    ) || world.chests.some((c) => gapTo(site, c.position) < CHEST_RADIUS)
  );
}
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
  if (isAtWorkshop(site)) return "Per arti stalo ir lentpjūvės.";
  if (isInForest(site, surroundings)) return "Trukdo medis arba skrynia.";
  if (state.structures.some((other) => collides(site, other)))
    return "Čia jau kažkas pastatyta.";
  return isOccupied(site, state) ? "Čia kažkas stovi." : null;
}
