import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import type { AdventurerRig } from "./adventurer-rig";
import { LIMBS } from "./adventurer-skeleton";
import { ankleOver, footStep, hipBounce, runShare, strideLength } from "./gait";
import { LONGEST_REACH, reachFor } from "./limb-reach";
export type LegPose = {
  /** Metres per second to the front and to the left of the body. */
  forward: number;
  sideways: number;
  /** Change of the direction of the body since the last frame, in radians. */
  turned: number;
  /** 0 upright, 1 in a full crouch. */
  crouch: number;
  /** Metres that the left foot stands in front of the right one. */
  spread: number;
  /** Where a blow moves the weight of the body: to the front and down, in metres. */
  shift: number;
  sink: number;
  /** 0 on the ground, 1 on a ladder. */
  climb: number;
  climbPhase: number;
  /** 0 on the ground, 1 in the air. */
  air: number;
  /** 0 upright, 1 lying. */
  collapse: number;
  /** Height of the ground at a point of the body frame, seen from its origin. */
  ground: (x: number, z: number) => number;
};
type SideName = "R" | "L";
/** A foot in the frame of the body, whose origin is on the ground. */
type Foot = { ankle: Vector3; yaw: number; pitch: number };
const { clamp, lerp, smoothstep } = MathUtils;
const { sin, sqrt, abs, PI } = Math;
export const SIDES = [
  ["R", -1],
  ["L", 1],
] as const;
export const STANDING_SPEED = 0.08;
const STATE_SMOOTHING = 11;
const FOOT_TURN_SMOOTHING = 20;
/** Sideways steps turn the hips, but not completely. */
const HIP_TURN = 0.72;
/** A standing body turns this far over its feet before they step after it. */
const LARGEST_TWIST = 0.55;
const SMALL_TWIST = 0.1;
/** Seconds after which feet also correct a small twist. */
const PATIENCE = 0.5;
const TURN_STEP_SECONDS = 0.4;
const TURN_STEP_LIFT = 0.06;
/** A foot that changes its place under a standing body is lifted. */
const LUNGE_LIFT = 0.12;
/** Height of the hips above the ground, in metres. */
const HIPS = {
  standing: LIMBS.hipHeight - 0.012,
  running: LIMBS.hipHeight - 0.075,
  crouching: 0.5,
} as const;
/** The hips go back in a crouch, so that the weight stays over the feet. */
const CROUCH_BACK = 0.1;
const CROUCH_SPREAD = 0.16;
const NARROW_TRACK = 0.4;
const HIP_SWAY = 0.022;
const HIP_ROLL = 0.05;
const HIP_YAW = 0.12;
const LEG_LENGTH = (LIMBS.thigh + LIMBS.shin) * LONGEST_REACH;
const SOFTNESS = 0.03;
const SLOPE_PROBE = 0.12;
/** Feet without ground, seen from the hips. */
const AIR_FEET: Record<SideName, { place: Vector3; pitch: number }> = {
  R: { place: new Vector3(-0.13, -0.66, -0.2), pitch: 0.6 },
  L: { place: new Vector3(0.13, -0.52, 0.17), pitch: 0.3 },
};
const RUNG = { width: 0.13, height: -0.56, reach: 0.18, depth: 0.3 };
const LYING_FOOT = { width: 0.17, height: -0.78, pitch: 0.7 };
/** The smaller of two values, without a sudden change between them. */
function softMin(a: number, b: number) {
  const mix = clamp(0.5 + (b - a) / (2 * SOFTNESS), 0, 1);
  return lerp(b, a, mix) - SOFTNESS * mix * (1 - mix);
}
const turnY = (point: Vector3, yaw: number) =>
  point.applyAxisAngle(new Vector3(0, 1, 0), yaw);
/**
 * Moves the hips and the legs. Feet stay at their place on the ground, also on a
 * slope, and the legs bend to reach them.
 */
export class LegMotion {
  /** Counts strides. The right foot lands at whole numbers. */
  stride = 0;
  hipYaw = 0;
  hipRoll = 0;
  private readonly footYaw = { R: 0, L: 0 };
  private restless = 0;
  /** Seconds since the feet began to step after a turned body. */
  private turnStep = Infinity;
  private spread = 0;
  private lunge = 0;
  private time = 0;
  constructor(private readonly joints: AdventurerRig["joints"]) {}
  update(pose: LegPose, dt: number) {
    this.time += dt;
    this.advance(pose, dt);
    const feet = { R: this.footOf("R", pose), L: this.footOf("L", pose) };
    this.placeHips(pose, feet);
    for (const [side] of SIDES)
      this.bend(side, this.leaveGround(side, feet[side], pose));
  }
  private advance(pose: LegPose, dt: number) {
    const { forward, sideways, turned } = pose;
    const speed = Math.hypot(forward, sideways);
    const isMoving = speed > STANDING_SPEED;
    const isBackwards = forward < -0.25 * speed;
    const direction = isBackwards ? -1 : 1;
    const heading = isMoving
      ? Math.atan2(sideways * direction, forward * direction) * HIP_TURN
      : 0;
    if (isMoving) this.stride += (speed * dt) / strideLength(speed);
    this.turnFeet({ heading, isMoving, turned }, dt);
    this.hipYaw = (this.footYaw.R + this.footYaw.L) / 2;
    const old = this.spread;
    const blend = 1 - Math.exp(-STATE_SMOOTHING * 2 * dt);
    this.spread += (pose.spread - this.spread) * blend;
    const pace = dt ? abs(this.spread - old) / dt : 0;
    this.lunge += (Math.min(1, pace) - this.lunge) * blend;
  }
  /** Standing feet keep their direction in the world until the body is twisted. */
  private turnFeet(
    way: { heading: number; isMoving: boolean; turned: number },
    dt: number,
  ) {
    const { footYaw } = this;
    if (way.isMoving) {
      const blend = 1 - Math.exp(-STATE_SMOOTHING * dt);
      for (const [side] of SIDES)
        footYaw[side] += (way.heading - footYaw[side]) * blend;
      this.turnStep = Infinity;
      return;
    }
    for (const [side] of SIDES) footYaw[side] -= way.turned;
    this.turnStep += dt;
    const twist = Math.max(abs(footYaw.R), abs(footYaw.L));
    this.restless = twist > SMALL_TWIST ? this.restless + dt : 0;
    const isStepping = this.turnStep < TURN_STEP_SECONDS;
    if (!isStepping && (twist > LARGEST_TWIST || this.restless > PATIENCE)) {
      this.turnStep = 0;
      this.restless = 0;
    }
    const blend = 1 - Math.exp(-FOOT_TURN_SMOOTHING * dt);
    for (const [side] of SIDES)
      if (this.turnLift(side)) footYaw[side] -= footYaw[side] * blend;
    // A very fast turn drags the feet along.
    const limit = LARGEST_TWIST * 1.6;
    for (const [side] of SIDES)
      footYaw[side] = clamp(footYaw[side], -limit, limit);
  }
  /** The foot on the side of the turn steps first. */
  private turnLift(side: SideName) {
    const share = this.turnStep / TURN_STEP_SECONDS;
    const isFirst = side === "L";
    const own = isFirst ? share * 2 : share * 2 - 1;
    return own > 0 && own < 1 ? sin(PI * own) : 0;
  }
  private footOf(side: SideName, pose: LegPose): Foot {
    const { forward, sideways, crouch, ground } = pose;
    const speed = Math.hypot(forward, sideways);
    const sign = side === "R" ? -1 : 1;
    const step = footStep(this.stride + (side === "R" ? 0 : 0.5), speed);
    const way = speed
      ? new Vector3(sideways / speed, 0, forward / speed)
      : new Vector3();
    const yaw = this.footYaw[side];
    const width =
      LIMBS.hipWidth * (1 - NARROW_TRACK * runShare(speed) + crouch * 0.25);
    const stand = 1 - smoothstep(speed, 0, 2);
    const spread =
      this.spread * lerp(0.4, 1, stand) + crouch * CROUCH_SPREAD * stand;
    const place = turnY(new Vector3(sign * width, 0, (sign * spread) / 2), yaw);
    place.addScaledVector(way, step.along);
    const front = turnY(new Vector3(0, 0, 1), yaw);
    const slope = Math.atan(
      (ground(
        place.x + front.x * SLOPE_PROBE,
        place.z + front.z * SLOPE_PROBE,
      ) -
        ground(
          place.x - front.x * SLOPE_PROBE,
          place.z - front.z * SLOPE_PROBE,
        )) /
        (2 * SLOPE_PROBE),
    );
    const pitch = step.pitch * way.dot(front);
    const ankle = ankleOver(pitch);
    const lift =
      step.lift +
      this.turnLift(side) * TURN_STEP_LIFT +
      (side === "L" ? this.lunge * LUNGE_LIFT * stand : 0);
    place.y = ground(place.x, place.z) + ankle.y + lift;
    place.addScaledVector(front, ankle.z);
    return { ankle: place, yaw, pitch: pitch - slope };
  }
  private placeHips(pose: LegPose, feet: Record<SideName, Foot>) {
    const { forward, sideways, crouch, climb, collapse } = pose;
    const { hips } = this.joints;
    const speed = Math.hypot(forward, sideways);
    const swing = Math.min(1, speed / 2) * (1 - climb) * (1 - collapse);
    const run = runShare(speed);
    // The weight is over the right foot in the middle of its stance.
    const support = Math.cos((this.stride - 0.2) * 2 * PI) * swing;
    const idle = sin(this.time * 0.55) * (1 - swing) * (1 - collapse);
    const sway = (-support - idle * 0.7) * HIP_SWAY;
    hips.position.x = sway * (1 - climb);
    hips.position.z =
      (pose.shift - crouch * CROUCH_BACK) * (1 - climb) * (1 - collapse);
    const reachForward = Math.cos(this.stride * 2 * PI);
    this.hipRoll = -support * HIP_ROLL * (1 - run * 0.4);
    const yaw =
      (this.hipYaw + reachForward * HIP_YAW * swing) *
      (1 - climb) *
      (1 - collapse);
    hips.quaternion.setFromEuler(new Euler(0, yaw, this.hipRoll, "YXZ"));
    let height =
      lerp(lerp(HIPS.standing, HIPS.running, run), HIPS.crouching, crouch) +
      hipBounce(this.stride, speed) * (1 - crouch) -
      pose.sink;
    for (const [side, sign] of SIDES) {
      const hip = new Vector3(sign * LIMBS.hipWidth, 0, 0)
        .applyQuaternion(hips.quaternion)
        .add(hips.position)
        .setY(0);
      const { ankle } = feet[side];
      const aside = Math.hypot(ankle.x - hip.x, ankle.z - hip.z);
      const highest =
        ankle.y + sqrt(Math.max(0, LEG_LENGTH ** 2 - aside ** 2)) - 0.01;
      height = softMin(height, highest);
    }
    const isHanging = Math.max(climb, pose.air, collapse);
    hips.position.y = lerp(height, LIMBS.hipHeight, isHanging);
  }
  /** Mixes a step on the ground with the poses of a ladder, a jump and a fall. */
  private leaveGround(side: SideName, foot: Foot, pose: LegPose): Foot {
    const { hips } = this.joints;
    const sign = side === "R" ? -1 : 1;
    const mix = (goal: Vector3, pitch: number, share: number) => {
      if (!share) return;
      foot.ankle.lerp(goal.add(hips.position), share);
      foot.pitch = lerp(foot.pitch, pitch, share);
      foot.yaw *= 1 - share;
    };
    const { place, pitch } = AIR_FEET[side];
    mix(place.clone(), pitch, pose.air);
    const reach = sin(pose.climbPhase) * sign;
    const rung = RUNG.height + reach * RUNG.reach;
    mix(new Vector3(sign * RUNG.width, rung, RUNG.depth), 0, pose.climb);
    const { width, height, pitch: limp } = LYING_FOOT;
    mix(new Vector3(sign * width, height, 0), limp, pose.collapse);
    return foot;
  }
  private bend(side: SideName, { ankle, yaw, pitch }: Foot) {
    const { joints } = this;
    const { position, quaternion } = joints.hips;
    const toHips = quaternion.clone().invert();
    const sign = side === "R" ? -1 : 1;
    const pole = turnY(new Vector3(sign * 0.12, 0, 1), yaw);
    const turns = reachFor(
      {
        root: new Vector3(sign * LIMBS.hipWidth, 0, 0),
        upper: LIMBS.thigh,
        lower: LIMBS.shin,
        fold: "back",
      },
      {
        end: ankle.clone().sub(position).applyQuaternion(toHips),
        pole: pole.applyQuaternion(toHips),
      },
    );
    joints[`thigh${side}`].quaternion.copy(turns.upper);
    joints[`shin${side}`].quaternion
      .copy(turns.upper)
      .invert()
      .multiply(turns.lower);
    joints[`foot${side}`].quaternion
      .copy(turns.lower)
      .invert()
      .multiply(toHips)
      .multiply(new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, "YXZ")));
  }
}
