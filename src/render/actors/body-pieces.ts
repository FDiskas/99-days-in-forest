import type { BufferGeometry, Vector3Tuple } from "three";
import type { Look } from "../../domain/types";
import type { JointName } from "./adventurer-skeleton";
import type { Block, Ring } from "./block-mesh";
export const PALETTE = {
  skin: "#edb488",
  skinShade: "#cf8a60",
  hair: "#74492a",
  /** Lighter than the vest, so that the braid shows on it. */
  braidedHair: "#8a5835",
  shirt: "#f0e2c8",
  shirtShade: "#d5c3a2",
  vest: "#4f3018",
  trim: "#7d4c22",
  trousers: "#7d6a54",
  seam: "#56473a",
  leather: "#5c361a",
  darkLeather: "#3f2514",
  sole: "#38200f",
  metal: "#b8bcc2",
  eyeWhite: "#ffffff",
  iris: "#7a4a22",
  eyeDark: "#2b1b12",
  lips: "#b9574c",
} as const;
export type Piece = Block & { joint: JointName };
export type Side = -1 | 1;
export const SIDES = [
  ["R", -1],
  ["L", 1],
] as const;
type Place = {
  /** The middle of the part. Its shapes are written down relative to it. */
  origin: Vector3Tuple;
  /** Makes the part slimmer or wider around its middle. */
  girth?: Vector3Tuple;
};
/** Adds shapes to one bone of the body. */
export const piecesOf =
  (joint: JointName, { origin, girth = [1, 1, 1] }: Place) =>
  (shape: BufferGeometry, color: string, wear = 0): Piece => ({
    joint,
    shape: shape.scale(...girth).translate(...origin),
    color,
    wear,
  });
/** Cross-sections in a short form: height, half width, half depth, shift to the front. */
export const rings = (
  ...rows: [y: number, rx: number, rz: number, z?: number][]
) => rows.map(([y, rx, rz, z = 0]): Ring => ({ y, rx, rz, z }));
export const thin = (width: number) => ({ width, depth: 0.012 });
/** Half of the distance between the shoulders, in units of the model. */
export const SHOULDER_X: Record<Look, number> = { man: 0.32, woman: 0.275 };
/** The arms of the woman are slimmer, but as long as those of the man. */
export const ARM_GIRTH: Record<Look, Vector3Tuple> = {
  man: [1, 1, 1],
  woman: [0.84, 1, 0.84],
};
/** Only the width changes, so that boots of the same length fit both. */
export const LEG_GIRTH: Record<Look, Vector3Tuple> = {
  man: [1, 1, 1],
  woman: [0.92, 1, 1],
};
