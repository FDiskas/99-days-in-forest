import { CONFIG } from "../config";
import { TABLE_LOGS } from "./constants";
import { angleTo, distance, towards } from "./math";
import { closestPoint, gapToPoint, type Segment } from "./segments";
import type {
  RecipeKind,
  State,
  Structure,
  StructureKind,
  Vec2,
} from "./types";
export const STRUCTURE_KINDS: StructureKind[] = [
  "fence",
  "torch",
  "tower",
  "gate",
  "trap",
  "bell",
];
export const RECIPE_KINDS: RecipeKind[] = [
  ...STRUCTURE_KINDS,
  "coat",
  "javelins",
  "armor",
  "pouch",
  "boots",
];
export const isStructureKind = (kind: RecipeKind): kind is StructureKind =>
  (STRUCTURE_KINDS as RecipeKind[]).includes(kind);
export const FENCE_LENGTH: number = CONFIG.structures.fenceLength;
export const FENCE_HEIGHT: number = CONFIG.structures.fenceHeight;
export const TOWER_HEIGHT: number = CONFIG.structures.towerHeight;
/** Half of the width of a tower. */
export const TOWER_HALF = 1.5;
const LADDER_GAP = 0.55;
const QUARTER_TURN = Math.PI / 2;
export type Place = { position: Vec2; yaw: number };
export type Box = Place & { halfWidth: number; halfDepth: number };
const TABLE_POSITION: Vec2 = { x: 4.6, z: -3.6 };
const TABLE_YAW = angleTo(TABLE_POSITION, { x: 0, z: 0 });
/** The table and the saw stand next to the fire and look at it. */
export const TABLE: Box = {
  position: TABLE_POSITION,
  yaw: TABLE_YAW,
  halfWidth: 1,
  halfDepth: 0.45,
};
export const GRINDER: Box = {
  position: towards(TABLE_POSITION, TABLE_YAW - QUARTER_TURN, 2.4),
  yaw: TABLE_YAW,
  halfWidth: 0.65,
  halfDepth: 0.45,
};
const RADIO_POSITION: Vec2 = { x: -4.6, z: -3.6 };
/** The broken radio waits next to the fire from the first day on. */
export const RADIO: Box = {
  position: RADIO_POSITION,
  yaw: angleTo(RADIO_POSITION, { x: 0, z: 0 }),
  halfWidth: 0.5,
  halfDepth: 0.35,
};
export const isTableBuilt = ({ tableLogs }: Pick<State, "tableLogs">) =>
  tableLogs >= TABLE_LOGS;
export function wallsOf({
  position,
  yaw,
  halfWidth,
  halfDepth,
}: Box): Segment[] {
  const corner = (across: number, along: number) =>
    towards(
      towards(position, yaw + QUARTER_TURN, across * halfWidth),
      yaw,
      along * halfDepth,
    );
  const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  return corners.map((a, i) => ({ a, b: corners[(i + 1) % 4]! }));
}
/** Bodies cannot walk through these. */
export const isBlocking = ({ kind }: Pick<Structure, "kind">) =>
  kind === "fence" || kind === "gate" || kind === "tower";
/** A gate is a part of a fence that can open. */
export const isFencing = ({ kind }: Pick<Structure, "kind">) =>
  kind === "fence" || kind === "gate";
export const fenceLine = ({ position, yaw }: Place): Segment => ({
  a: towards(position, yaw - QUARTER_TURN, FENCE_LENGTH / 2),
  b: towards(position, yaw + QUARTER_TURN, FENCE_LENGTH / 2),
});
/** Feet on top of a fence reach this far over its sides. */
const FENCE_FOOTING = 0.6;
/** The fence or gate that can carry somebody at this point. */
export const fencingUnder = (
  point: Vec2,
  { structures }: Pick<State, "structures">,
) =>
  structures.find(
    (structure) =>
      isFencing(structure) &&
      gapToPoint(point, fenceLine(structure)) < FENCE_FOOTING,
  );
export const towerBox = ({ position, yaw }: Place): Box => ({
  position,
  yaw,
  halfWidth: TOWER_HALF,
  halfDepth: TOWER_HALF,
});
/** The outline on the ground. Small things are a single point. */
export function outlineOf({
  kind,
  ...place
}: Pick<Structure, "kind" | "position" | "yaw">): Segment[] {
  switch (kind) {
    case "fence":
    case "gate":
      return [fenceLine(place)];
    case "torch":
    case "trap":
    case "bell":
      return [{ a: place.position, b: place.position }];
    case "tower":
      return wallsOf(towerBox(place));
  }
}
/** Where the point lies, seen from the middle of the box. */
export function insideOut({ position, yaw }: Place, point: Vec2) {
  const x = point.x - position.x,
    z = point.z - position.z;
  return {
    across: x * Math.cos(yaw) - z * Math.sin(yaw),
    along: x * Math.sin(yaw) + z * Math.cos(yaw),
  };
}
export function isInside(box: Box, point: Vec2, margin = 0) {
  const { across, along } = insideOut(box, point);
  return (
    Math.abs(across) <= box.halfWidth + margin &&
    Math.abs(along) <= box.halfDepth + margin
  );
}
export const nearestPointOf = (structure: Structure, point: Vec2) =>
  outlineOf(structure)
    .map((segment) => closestPoint(point, segment))
    .reduce((best, next) =>
      distance(next, point) < distance(best, point) ? next : best,
    );
/** The point on the ground where the ladder of a tower begins. */
export const ladderFoot = ({ position, yaw }: Place) =>
  towards(position, yaw, TOWER_HALF + LADDER_GAP);
