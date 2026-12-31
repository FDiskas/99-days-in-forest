import { MathUtils } from "three";
import { LIMBS } from "./adventurer-skeleton";
const { lerp, smoothstep } = MathUtils;
const { cos, sin, exp, PI } = Math;
/** One foot at a moment of a stride. */
export type FootStep = {
  /** Metres in the direction of travel, seen from the hips. */
  along: number;
  /** Metres above the ground. */
  lift: number;
  /** Positive while the heel is up, negative while the toes are up. */
  pitch: number;
};
const WALK_ENDS = 2.4;
const RUN_STARTS = 6.5;
/** The longest way of the body over a foot on the ground, in metres. */
const LONGEST_STANCE = 0.9;
/** Metres per second at which a stance reaches about two thirds of this. */
const STANCE_GROWTH = 1.6;
/** This share of a stride a foot stays on the ground: in a slow walk and in a run. */
const DUTY = { walk: 0.62, run: 0.27 } as const;
const LIFT = { walk: 0.09, run: 0.3 } as const;
/** The foot swings a little past both ends of its way, like a pendulum. */
const OVERSWING = 0.4;
/** A runner lands with the foot closer to the body than a walker. */
const RUN_LAG = 0.1;
/** Radians of the foot when it lands and when it pushes off. */
const LANDING_PITCH = { walk: -0.32, run: -0.12 } as const;
const PUSH_PITCH = { walk: 0.62, run: 0.8 } as const;
const HEEL_DOWN_AT = 0.16;
const HEEL_UP_AT = 0.55;
const RUN_BOUNCE = 0.035;
/** 0 for a walk, 1 for a full run. */
export const runShare = (speed: number) =>
  smoothstep(speed, WALK_ENDS, RUN_STARTS);
/** Metres that a foot stays behind while it stands and the body goes on. */
const stanceLength = (speed: number) =>
  LONGEST_STANCE * (1 - exp(-speed / STANCE_GROWTH));
export const dutyOf = (speed: number) =>
  lerp(DUTY.walk, DUTY.run, smoothstep(speed, 1, 5.5));
/** Metres for one step of each leg. A foot on the ground then never slides. */
export const strideLength = (speed: number) =>
  stanceLength(speed) / dutyOf(speed);
/** How strongly arms and shoulders swing, from 0 to 1. */
export const swingAt = (speed: number) => 1 - exp(-speed / 3.6);
/** A curve between two places that starts and ends with a backward speed. */
function swingBetween(from: number, to: number, share: number) {
  const s2 = share * share,
    s3 = s2 * share;
  const slope = (from - to) * OVERSWING;
  return (
    (2 * s3 - 3 * s2 + 1) * from +
    (3 * s2 - 2 * s3) * to +
    (s3 - 2 * s2 + share + s3 - s2) * slope
  );
}
/** One foot of a walking or running body. `turn` counts strides, 0 is the landing. */
export function footStep(turn: number, speed: number): FootStep {
  const share = turn - Math.floor(turn);
  const duty = dutyOf(speed);
  const run = runShare(speed);
  const effort = smoothstep(speed, 0, 1.2);
  const stance = stanceLength(speed);
  const front = stance * (0.5 - RUN_LAG * run);
  const back = front - stance;
  const landing = lerp(LANDING_PITCH.walk, LANDING_PITCH.run, run) * effort;
  const push = lerp(PUSH_PITCH.walk, PUSH_PITCH.run, run) * effort;
  if (share < duty) {
    const rolled = share / duty;
    return {
      along: lerp(front, back, rolled),
      lift: 0,
      pitch:
        landing * (1 - smoothstep(rolled, 0, HEEL_DOWN_AT)) +
        push * smoothstep(rolled, HEEL_UP_AT, 1),
    };
  }
  const swung = (share - duty) / (1 - duty);
  return {
    along: swingBetween(back, front, swung),
    lift: lerp(LIFT.walk, LIFT.run, run) * effort * sin(PI * swung ** 0.85),
    pitch: lerp(push, landing, smoothstep(swung, 0.15, 0.95)),
  };
}
/** Both feet of a runner leave the ground for a moment. The hips are highest then. */
export const hipBounce = (turn: number, speed: number) =>
  -cos(4 * PI * (turn - dutyOf(speed) / 2)) * RUN_BOUNCE * runShare(speed);
/**
 * Where the ankle is while the foot rolls over its heel or its toes. Measured from
 * the point of the ground under the ankle of a flat foot.
 */
export function ankleOver(pitch: number) {
  const pivot = pitch > 0 ? LIMBS.toes : LIMBS.heel;
  return {
    y: LIMBS.ankle * cos(pitch) + pivot * sin(pitch),
    z: pivot + LIMBS.ankle * sin(pitch) - pivot * cos(pitch),
  };
}
