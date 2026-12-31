import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { Slot, SwingResult } from "../../domain/types";
const { lerp } = MathUtils;
/**
 * How the body carries a tool. Points are metres from the middle between the
 * shoulders: +X is the left side of the body, +Y is up, +Z is to the front.
 */
export type Hold = {
  /** 1 while the right hand holds something, 0 while it swings freely. */
  grasp: number;
  hand: Vector3;
  /** Turns the handle, which runs along +Y of the tool. */
  tool: Quaternion;
  /** The side to which the right elbow points. */
  elbow: Vector3;
  /** Where the left hand holds the handle, in metres from the right hand. */
  support: number;
  /** 1 while the left hand helps, 0 while it swings freely. */
  supportGrasp: number;
  /** Turn of the chest to the left, in radians. */
  twist: number;
  /** The chest leans to the front, in radians. */
  lean: number;
  /** Metres that the left foot stands in front of the right one. */
  spread: number;
  /** Metres by which the weight of the body moves to the front. */
  shift: number;
  /** Metres by which the hips go down. */
  sink: number;
};
type Point = readonly [x: number, y: number, z: number];
type HoldPlan = Partial<
  Omit<Hold, "hand" | "tool" | "elbow" | "grasp" | "supportGrasp">
> & {
  hand: Point;
  /** Direction of the handle from the hand to the head of the tool. */
  shaft: Point;
  /** Direction of the cutting edge. */
  edge: Point;
  elbow?: Point;
};
export const ELBOW_BACK: Point = [-0.35, -0.4, -0.85];
/** The edge of every tool looks along -Z of its model. */
function toolTurn(shaft: Point, edge: Point) {
  const up = new Vector3(...shaft).normalize();
  const right = new Vector3().crossVectors(new Vector3(...edge), up);
  right.normalize();
  const back = new Vector3().crossVectors(right, up);
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(right, up, back),
  );
}
export const hold = ({
  hand,
  shaft,
  edge,
  elbow,
  ...rest
}: HoldPlan): Hold => ({
  grasp: 1,
  hand: new Vector3(...hand),
  tool: toolTurn(shaft, edge),
  elbow: new Vector3(...(elbow ?? ELBOW_BACK)),
  support: 0,
  supportGrasp: rest.support ? 1 : 0,
  twist: 0,
  lean: 0,
  spread: 0,
  shift: 0,
  sink: 0,
  ...rest,
});
export type ToolHolds = {
  carry: Hold;
  raised: Hold;
  /** The moment in which the tool meets its target. */
  struck: Hold;
  /** Where the tool goes when nothing stops it. */
  missed: Hold;
};
/** Nothing happens to a tool that cannot strike. */
export const always = (carry: Hold): ToolHolds => ({
  carry,
  raised: carry,
  struck: carry,
  missed: carry,
});
const AXE: ToolHolds = {
  carry: hold({
    hand: [-0.33, -0.31, 0.2],
    shaft: [0.12, 0.8, 0.55],
    edge: [0, -0.55, 0.8],
    twist: -0.08,
    spread: 0.1,
  }),
  raised: hold({
    hand: [-0.33, 0.24, 0.02],
    shaft: [0.15, 0.55, -0.85],
    edge: [0, 0.85, 0.55],
    elbow: [-1, -0.2, 0.35],
    twist: -0.6,
    lean: -0.16,
    spread: 0.2,
    shift: -0.07,
  }),
  struck: hold({
    hand: [-0.13, -0.27, 0.4],
    shaft: [0.2, -0.15, 1],
    edge: [0, -1, -0.15],
    twist: 0.4,
    lean: 0.34,
    spread: 0.36,
    shift: 0.1,
    sink: 0.07,
  }),
  missed: hold({
    hand: [-0.1, -0.38, 0.28],
    shaft: [0.6, -0.62, 0.5],
    edge: [0.2, -0.6, -0.8],
    twist: 0.72,
    lean: 0.42,
    spread: 0.36,
    shift: 0.12,
    sink: 0.1,
  }),
};
const thrust = (reach: Pick<Hold, "lean" | "shift">): Hold => ({
  ...hold({
    hand: [-0.17, -0.12, 0.5],
    shaft: [-0.33, 0.02, 0.94],
    edge: [0, -1, 0],
    support: 0.42,
    twist: 0.35,
    spread: 0.5,
    sink: 0.07,
    ...reach,
  }),
  // The right arm pushes the spear out of the left hand.
  supportGrasp: 0,
});
/** The spear crosses the body, so the turned chest makes it point to the front. */
const SPEAR: ToolHolds = {
  carry: hold({
    hand: [-0.25, -0.33, 0.05],
    shaft: [0.6, 0.29, 0.745],
    edge: [0, -1, 0],
    support: 0.42,
    twist: -0.55,
    lean: 0.05,
    spread: 0.24,
  }),
  raised: hold({
    hand: [-0.36, -0.27, -0.12],
    shaft: [0.61, 0.13, 0.78],
    edge: [0, -1, 0],
    support: 0.57,
    twist: -0.85,
    lean: -0.04,
    spread: 0.3,
    shift: -0.08,
    sink: 0.03,
  }),
  struck: thrust({ lean: 0.24, shift: 0.14 }),
  missed: thrust({ lean: 0.3, shift: 0.19 }),
};
const SACK = always(
  hold({
    hand: [-0.43, -0.43, 0.04],
    shaft: [0, 1, 0],
    edge: [0, 0, -1],
    elbow: [-0.7, 0, -0.7],
    lean: 0.03,
  }),
);
const EMPTY = always({
  ...hold({ hand: [-0.3, -0.5, 0.05], shaft: [0, 1, 0], edge: [0, 0, -1] }),
  grasp: 0,
});
const HOLDS: Record<Slot, ToolHolds> = { 1: AXE, 2: SPEAR, 3: SACK, 4: EMPTY };
export const EMPTY_HANDS = EMPTY.carry;
/** The hold between two others: 0 is the first, 1 is the second. */
export function mixHolds(from: Hold, to: Hold, share: number): Hold {
  const between = (key: keyof Omit<Hold, "hand" | "tool" | "elbow">) =>
    lerp(from[key], to[key], share);
  return {
    grasp: between("grasp"),
    hand: from.hand.clone().lerp(to.hand, share),
    tool: from.tool.clone().slerp(to.tool, share),
    elbow: from.elbow.clone().lerp(to.elbow, share),
    support: between("support"),
    supportGrasp: between("supportGrasp"),
    twist: between("twist"),
    lean: between("lean"),
    spread: between("spread"),
    shift: between("shift"),
    sink: between("sink"),
  };
}
/** The blow lasts a little less than the pause between two attacks. */
export const SWING_SECONDS = 0.48;
const RAISED_AT = 0.1;
const STRUCK_AT = 0.19;
/** A tool that met nothing swings on until here. */
const MISSED_AT = 0.28;
/** A tool that hit something bounces, and stays there for a moment. */
const BOUNCED_AT = 0.23;
const RECOVERS_AT = 0.3;
const BOUNCE = 0.16;
const { smoothstep } = MathUtils;
/** The end of a blow is the fastest part of it. */
const accelerate = (moment: number, from: number, to: number) =>
  MathUtils.clamp((moment - from) / (to - from), 0, 1) ** 1.6;
/** One blow: a moment after its start, and what it met. */
export type Blow = { sinceSwing: number; result: SwingResult };
/** Goes through the holds of a tool during a blow. */
export function strikeWith(
  { carry, raised, struck, missed }: ToolHolds,
  { sinceSwing, result }: Blow,
) {
  if (sinceSwing >= SWING_SECONDS) return carry;
  if (sinceSwing < RAISED_AT)
    return mixHolds(carry, raised, smoothstep(sinceSwing, 0, RAISED_AT));
  if (sinceSwing < STRUCK_AT)
    return mixHolds(
      raised,
      struck,
      accelerate(sinceSwing, RAISED_AT, STRUCK_AT),
    );
  const isMiss = result === "air";
  const end = isMiss ? missed : mixHolds(struck, raised, BOUNCE);
  const endsAt = isMiss ? MISSED_AT : BOUNCED_AT;
  if (sinceSwing < endsAt) {
    const share = MathUtils.clamp(
      (sinceSwing - STRUCK_AT) / (endsAt - STRUCK_AT),
      0,
      1,
    );
    return mixHolds(struck, end, share * (2 - share));
  }
  return mixHolds(
    end,
    carry,
    smoothstep(sinceSwing, RECOVERS_AT, SWING_SECONDS),
  );
}
/** The hold of a tool of the whole body at a moment of a blow. */
export const holdAt = (slot: Slot, blow: Blow) => strikeWith(HOLDS[slot], blow);
/** The point on the handle that the left hand holds. */
export const supportPoint = ({ hand, tool, support }: Hold) =>
  new Vector3(0, support, 0).applyQuaternion(tool).add(hand);
