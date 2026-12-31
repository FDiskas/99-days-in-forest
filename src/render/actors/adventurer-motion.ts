import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import { angleDelta } from "../../domain/math";
import type { Slot } from "../../domain/types";
import type { AdventurerRig } from "./adventurer-rig";
import { LIMBS, shoulderWidth } from "./adventurer-skeleton";
import { BraidMotion } from "./braid-motion";
import { runShare, swingAt } from "./gait";
import { LegMotion, STANDING_SPEED } from "./leg-motion";
import { signAt, type SignMoment } from "./left-arm-signs";
import { reachFor } from "./limb-reach";
import { Spring } from "./spring";
import {
  EMPTY_HANDS,
  holdAt,
  mixHolds,
  supportPoint,
  type Blow,
  type Hold,
} from "./tool-holds";
export type AdventurerPose = Blow & {
  /** Metres per second to the front of the body. Negative while it walks backwards. */
  forward: number;
  /** Metres per second to the left of the body. */
  sideways: number;
  /** Metres per second upwards, 0 on the ground. */
  rise: number;
  /** Metres of the feet above the ground. */
  altitude: number;
  /** Direction of the body in the world. */
  yaw: number;
  /** The look up or down in radians. Up is positive. */
  pitch: number;
  slot: Slot;
  /** What the left arm shows to the others. */
  sign: SignMoment;
  isCrouching: boolean;
  isOnLadder: boolean;
  /** 0 upright, 1 on the ground. */
  collapse: number;
  /** Height of the ground at a point of the body frame, seen from the feet. */
  ground: (x: number, z: number) => number;
};
const { clamp, lerp, smoothstep } = MathUtils;
const HOLD_SMOOTHING = 34;
const STATE_SMOOTHING = 11;
const CROUCH_SMOOTHING = 10;
/** Metres that the hands climb before the same hand reaches up again. */
const CLIMB_CYCLE = 1.1;
/** Metres per second upwards or downwards that only a body in the air has. */
const AIR_SPEED = 1.2;
const LANDED_ALTITUDE = 0.06;
/** A body that stays at one height for this long stands on something. */
const STEADY_SECONDS = 0.12;
/** How much of the pose of a fall a jump shows. */
const JUMP_POSE = 0.55;
/** A body that sinks faster than this is falling. */
const FALL_SPEED = 4.6;
const FULL_FALL_SPEED = 7;
const LANDING = { pace: 12, damping: 0.62 } as const;
/** The part of the speed of a fall that bends the knees. */
const LANDING_WEIGHT = 0.95;
const HARDEST_LANDING = 8;
const DEEPEST_LANDING = 0.26;
/** This share of the turned hips pulls the chest along. */
const CHEST_FOLLOWS = 0.25;
const CROUCH_LEAN = 0.42;
/** A runner leans into a curve, in radians for each radian and metre per second. */
const CURVE_LEAN = 0.007;
const LARGEST_CURVE_LEAN = 0.13;
/** Turn of the finger bones around a handle and in a relaxed hand. */
const FINGERS = { closed: 1.25, relaxed: 0.3 } as const;
/** The wrist follows a handle only by this share of its slope. */
const WRIST_BEND = 0.6;
const LYING = { turn: -1.5, height: 0.17, shift: 0.35 };
/**
 * Turns the hand so that the fingers close around a handle, thumb to its head.
 * A handle along the forearm leaves the hand straight.
 */
function handAround(shaft: Vector3) {
  const across = Math.hypot(shaft.x, shaft.z);
  const turn = Math.atan2(shaft.x, shaft.z);
  const bend = -Math.asin(clamp(shaft.y, -1, 1)) * WRIST_BEND;
  return new Quaternion().slerp(
    new Quaternion().setFromEuler(new Euler(bend, turn, 0, "YXZ")),
    smoothstep(across, 0.15, 0.5),
  );
}
/** Points of holds are measured from here. */
const BETWEEN_SHOULDERS = new Vector3(0, LIMBS.shoulderHeight, 0);
/** Poses the main character from its movement and its tool. */
export class AdventurerMotion {
  private readonly legs: LegMotion;
  private readonly braid: BraidMotion;
  private climbPhase = 0;
  private time = 0;
  /** 0 on the ground, 1 on a ladder. */
  private climb = 0;
  private crouch = 0;
  /** 0 on the ground, 1 in free fall. */
  private air = 0;
  private isAirborne = false;
  private steadySeconds = 0;
  private fallSpeed = 0;
  private readonly landing = new Spring(LANDING);
  private yaw: number | null = null;
  /** Radians per second to the left. */
  private turning = 0;
  private hold: Hold = EMPTY_HANDS;
  constructor(private readonly rig: AdventurerRig) {
    this.legs = new LegMotion(rig.joints);
    this.braid = new BraidMotion(rig.joints);
  }
  get isClimbing() {
    return this.climb > 0.5;
  }
  update(pose: AdventurerPose, dt: number) {
    const turned = this.advance(pose, dt);
    const { hold } = this;
    this.legs.update(
      {
        forward: pose.forward,
        sideways: pose.sideways,
        turned,
        crouch: this.crouch,
        spread: hold.spread,
        shift: hold.shift,
        sink: hold.sink + clamp(-this.landing.value, 0, DEEPEST_LANDING),
        climb: this.climb,
        climbPhase: this.climbPhase,
        air: this.air,
        collapse: pose.collapse,
        ground: pose.ground,
      },
      dt,
    );
    this.poseTorso(pose, dt);
    this.poseArms(pose);
    this.poseBody(pose);
  }
  /** Returns how far the body has turned since the last frame. */
  private advance(pose: AdventurerPose, dt: number) {
    const blend = 1 - Math.exp(-STATE_SMOOTHING * dt);
    this.time += dt;
    const turned = angleDelta(pose.yaw, this.yaw ?? pose.yaw);
    this.yaw = pose.yaw;
    if (dt) this.turning += (turned / dt - this.turning) * blend;
    this.climbPhase += (pose.rise * dt * Math.PI * 2) / CLIMB_CYCLE;
    this.climb += (Number(pose.isOnLadder) - this.climb) * blend;
    const crouch = Number(pose.isCrouching) * (1 - this.climb);
    this.crouch +=
      (crouch - this.crouch) * (1 - Math.exp(-CROUCH_SMOOTHING * dt));
    this.fly(pose, dt);
    const falling = smoothstep(-pose.rise, FALL_SPEED, FULL_FALL_SPEED);
    const air = this.isAirborne ? lerp(JUMP_POSE, 1, falling) : 0;
    this.air += (air - this.air) * blend;
    const goal = pose.collapse > 0 ? EMPTY_HANDS : holdAt(pose.slot, pose);
    const holdBlend = 1 - Math.exp(-HOLD_SMOOTHING * dt);
    this.hold = mixHolds(this.hold, goal, holdBlend);
    return turned;
  }
  /** Notices the start and the end of a jump. A landing bends the knees. */
  private fly({ rise, altitude, isOnLadder }: AdventurerPose, dt: number) {
    const isMovingUpOrDown = Math.abs(rise) > AIR_SPEED;
    this.steadySeconds = isMovingUpOrDown ? 0 : this.steadySeconds + dt;
    const isUp = altitude > LANDED_ALTITUDE && !isOnLadder;
    const wasAirborne = this.isAirborne;
    this.isAirborne =
      isUp &&
      (isMovingUpOrDown ||
        (wasAirborne && this.steadySeconds < STEADY_SECONDS));
    if (this.isAirborne) this.fallSpeed = Math.max(this.fallSpeed, -rise);
    else {
      if (wasAirborne && !isOnLadder)
        this.landing.push(
          -Math.min(this.fallSpeed, HARDEST_LANDING) * LANDING_WEIGHT,
        );
      this.fallSpeed = 0;
    }
    this.landing.update(0, dt);
  }
  private poseTorso(pose: AdventurerPose, dt: number) {
    const { forward, sideways, pitch, collapse } = pose;
    const { chest, head } = this.rig.joints;
    const { hipYaw, hipRoll, stride } = this.legs;
    const upright = 1 - collapse;
    const speed = Math.hypot(forward, sideways);
    const breath = Math.sin(this.time * 1.9) * 0.014;
    const lean =
      this.hold.lean * (1 - this.climb) +
      this.crouch * CROUCH_LEAN +
      clamp(-this.landing.value, 0, DEEPEST_LANDING) * 1.2 +
      clamp(forward, -4, 8) * 0.03 -
      pitch * 0.22 * (1 - this.crouch * 0.6) +
      breath;
    // The shoulders turn against the hips: the left arm goes with the right leg.
    const sway =
      Math.cos(stride * 2 * Math.PI) * swingAt(speed) * 0.2 * (1 - this.air);
    const twist =
      (this.hold.twist - sway) * (1 - this.climb) + hipYaw * CHEST_FOLLOWS;
    const { y: hipTurn } = new Euler().setFromQuaternion(
      this.rig.joints.hips.quaternion,
      "YXZ",
    );
    chest.rotation.set(
      lean * upright,
      (twist - hipTurn) * upright,
      -hipRoll * 1.4,
      "YXZ",
    );
    const look = Math.sin(this.time * 0.7) * 0.05 * (1 - runShare(speed));
    const nod = -pitch * 0.7;
    head.rotation.set(
      (nod - lean) * upright,
      (look - twist) * upright,
      hipRoll * 0.4 + collapse * 0.35,
      "YXZ",
    );
    this.braid.update(
      {
        forward,
        rise: this.isAirborne ? pose.rise : 0,
        turning: this.turning,
        back: lean * upright,
        head: nod * upright,
      },
      dt,
    );
  }
  /** Where an arm without work goes, in metres from the middle between the shoulders. */
  private freeHand(
    side: -1 | 1,
    { forward, sideways, collapse }: AdventurerPose,
  ) {
    const speed = Math.hypot(forward, sideways);
    const run = runShare(speed);
    const width = shoulderWidth(this.rig.look);
    // Every arm swings against the leg of its side.
    const swing =
      Math.cos(this.legs.stride * 2 * Math.PI) * side * swingAt(speed);
    const reach = lerp(0.52, 0.37, run);
    const angle = lerp(0.1, 0.7, run) + swing * lerp(0.6, 0.85, run);
    const hand = new Vector3(
      side * (width + 0.05),
      -Math.cos(angle) * reach,
      Math.sin(angle) * reach,
    );
    // In a crouch the hands are in front of the knees, ready to grab.
    hand.lerp(new Vector3(side * 0.24, -0.4, 0.24), this.crouch * 0.8);
    hand.lerp(new Vector3(side * 0.6, 0.02, 0.16), this.air);
    return hand.lerp(new Vector3(side * 0.62, -0.38, 0.02), collapse);
  }
  private rungHand(side: -1 | 1) {
    const reach = Math.sin(this.climbPhase) * side;
    return new Vector3(side * 0.2, 0.1 + reach * 0.19, 0.38);
  }
  private poseArms(pose: AdventurerPose) {
    const { hold } = this;
    const speed = Math.hypot(pose.forward, pose.sideways);
    // Steps shake a held tool, so that it does not hang in the air.
    const step =
      speed > STANDING_SPEED
        ? Math.cos(this.legs.stride * 2 * Math.PI) * swingAt(speed)
        : 0;
    const shake = new Vector3(
      0,
      Math.abs(step) * 0.035 + this.landing.value * 0.25 + this.air * 0.05,
      -step * 0.07,
    );
    const carried = { ...hold, hand: hold.hand.clone().add(shake) };
    const right = this.freeHand(-1, pose).lerp(carried.hand, hold.grasp);
    const left = this.freeHand(1, pose).lerp(
      supportPoint(carried),
      hold.supportGrasp,
    );
    const elbowL = new Vector3(0.35, -0.4, -0.85);
    const sign = pose.collapse > 0 ? null : signAt(pose.sign, pose.pitch);
    if (sign) left.lerp(sign.hand, sign.share);
    this.reach("R", right.lerp(this.rungHand(-1), this.climb), hold.elbow);
    this.reach("L", left.lerp(this.rungHand(1), this.climb), elbowL);
  }
  private reach(side: "R" | "L", hand: Vector3, elbow: Vector3) {
    const { joints, look } = this.rig;
    const sign = side === "R" ? -1 : 1;
    const turns = reachFor(
      {
        root: new Vector3(sign * shoulderWidth(look), LIMBS.shoulderHeight, 0),
        upper: LIMBS.upperArm,
        lower: LIMBS.forearm,
        fold: "front",
      },
      { end: hand.add(BETWEEN_SHOULDERS), pole: elbow },
    );
    joints[`arm${side}`].quaternion.copy(turns.upper);
    joints[`forearm${side}`].quaternion
      .copy(turns.upper)
      .invert()
      .multiply(turns.lower);
    this.closeHand(side, turns.lower);
  }
  private closeHand(side: "R" | "L", forearm: Quaternion) {
    const { joints, grip } = this.rig;
    const { hold } = this;
    const grasp =
      side === "R" ? hold.grasp : Math.max(hold.supportGrasp, this.climb);
    const toolInArm = forearm.clone().invert().multiply(hold.tool);
    const shaft = new Vector3(0, 1, 0).applyQuaternion(toolInArm);
    const hand = joints[`hand${side}`].quaternion;
    hand.identity().slerp(handAround(shaft), grasp * (1 - this.climb));
    const curl = lerp(FINGERS.relaxed, FINGERS.closed, grasp);
    joints[`fingers${side}`].rotation.z = side === "R" ? curl : -curl;
    if (side === "R") grip.quaternion.copy(hand).invert().multiply(toolInArm);
  }
  /** Tips the whole body over after a collapse and leans it into a curve. */
  private poseBody({ collapse, forward }: AdventurerPose) {
    const { body } = this.rig;
    const fall = collapse * collapse;
    const curve = clamp(
      this.turning * Math.max(0, forward) * CURVE_LEAN,
      -LARGEST_CURVE_LEAN,
      LARGEST_CURVE_LEAN,
    );
    body.rotation.set(fall * LYING.turn, 0, -curve * (1 - collapse));
    body.position.set(0, fall * LYING.height, fall * LYING.shift);
  }
}
