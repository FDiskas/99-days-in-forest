import { Vector3 } from "three";
import type { Player } from "../domain/types";
import type { HandShape } from "./actors/fist";
import type { Sign } from "./actors/left-arm-signs";
import {
  always,
  hold,
  strikeWith,
  type Blow,
  type Hold,
  type ToolHolds,
} from "./actors/tool-holds";
/**
 * How the hands carry a tool in the first person view. Points are metres from the
 * eyes in the frame of the body: +X is left, +Y is up and +Z is to the front.
 */
const AXE: ToolHolds = {
  carry: hold({
    hand: [-0.36, -0.36, 0.6],
    shaft: [-0.1, 1, 0.24],
    edge: [0.5, 0, 0.85],
  }),
  raised: hold({
    hand: [-0.38, -0.1, 0.46],
    shaft: [-0.28, 0.85, -0.5],
    edge: [0.3, 0.45, 0.85],
    elbow: [-0.8, -0.6, 0],
  }),
  struck: hold({
    hand: [-0.13, -0.32, 0.66],
    shaft: [0.22, 0.2, 1],
    edge: [0.1, -1, 0.2],
  }),
  missed: hold({
    hand: [-0.02, -0.38, 0.62],
    shaft: [0.6, -0.02, 0.8],
    edge: [0.2, -1, 0],
  }),
};
const SPEAR: ToolHolds = {
  carry: hold({
    hand: [-0.34, -0.38, 0.4],
    shaft: [0.3, 0.2, 0.93],
    edge: [0, -1, 0.2],
    support: 0.3,
  }),
  raised: hold({
    hand: [-0.38, -0.36, 0.24],
    shaft: [0.27, 0.15, 0.95],
    edge: [0, -1, 0.2],
    support: 0.42,
  }),
  struck: hold({
    hand: [-0.2, -0.27, 0.58],
    shaft: [0.13, 0.08, 1],
    edge: [0, -1, 0.1],
    support: 0.17,
  }),
  missed: hold({
    hand: [-0.18, -0.28, 0.61],
    shaft: [0.1, 0.05, 1],
    edge: [0, -1, 0.1],
    support: 0.15,
  }),
};
const SACK = always(
  hold({
    hand: [-0.37, -0.28, 0.58],
    shaft: [0, 1, 0],
    edge: [0.5, 0, 0.85],
  }),
);
/** Hands without a tool are below the picture. */
const LOWERED = always(
  hold({ hand: [-0.34, -0.85, 0.35], shaft: [0, 0.6, 0.8], edge: [0, -1, 0] }),
);
export function holdsOf({ slot, spear }: Pick<Player, "slot" | "spear">) {
  if (slot === 1) return AXE;
  if (slot === 2 && spear) return SPEAR;
  return slot === 3 ? SACK : LOWERED;
}
export const viewHoldAt = (
  player: Pick<Player, "slot" | "spear">,
  blow: Blow,
): Hold => strikeWith(holdsOf(player), blow);
/** Below the picture, where the free left hand waits. */
export const LEFT_HAND_REST = new Vector3(0.42, -0.85, 0.3);
type Point = [number, number, number];
const turnOf = (shaft: Point, edge: Point) =>
  hold({ hand: [0, 0, 0], shaft, edge }).tool;
/** The shape and the turn of the left hand in every sign. */
export const SIGN_HANDS: Record<
  Sign,
  { shape: HandShape; turn: Hold["tool"] }
> = {
  wave: { shape: "open", turn: turnOf([-1, 0, 0], [0, 1, 0.1]) },
  point: { shape: "pointing", turn: turnOf([-0.25, 1, 0], [-0.1, 0.05, 1]) },
  throw: { shape: "fist", turn: turnOf([0, 0.15, 1], [0, 1, 0]) },
};
/** Where a shoulder is while its arm hangs, seen from the eyes. */
export const SHOULDER_IN_VIEW = new Vector3(0.3, -0.36, 0);
