import { MathUtils } from "three";
import type { HumanRig } from "./human-rig";
export type HumanPose = {
  /** Metres per second along the ground. */
  speed: number;
  /** 0 upright, 1 stalking low. */
  crouch: number;
  /** 0 relaxed, 1 weapon raised to strike. */
  windup: number;
  /** 1 at the moment of the blow, falling to 0. */
  strike: number;
  /** 1 right after a heavy hit, falling to 0. */
  stagger: number;
  /** 0 alive, 1 on the ground. */
  collapse: number;
};
const JOINT_SMOOTHING = 22;
const { clamp, lerp, smoothstep } = MathUtils;
/** Poses a human rig from its speed and its current action. */
export class HumanMotion {
  private phase: number;
  private time: number;
  constructor(
    private readonly rig: HumanRig,
    private readonly offset: number,
  ) {
    this.phase = offset;
    this.time = offset * 3;
  }
  update(pose: HumanPose, dt: number) {
    const strideLength = 1.25 + pose.speed * 0.2;
    this.phase += (pose.speed / strideLength) * Math.PI * dt * 1.4;
    this.time += dt;
    const blend = 1 - Math.exp(-JOINT_SMOOTHING * dt);
    this.poseLegs(pose, blend);
    this.poseTorso(pose, blend);
    this.poseArms(pose, blend);
    this.poseFall(pose);
  }
  private turn(
    joint: keyof HumanRig["joints"],
    [x, y, z]: [number, number, number],
    blend: number,
  ) {
    const { rotation } = this.rig.joints[joint];
    rotation.set(
      lerp(rotation.x, x, blend),
      lerp(rotation.y, y, blend),
      lerp(rotation.z, z, blend),
    );
  }
  private stride({ speed, collapse }: HumanPose) {
    return clamp(speed * 0.165, 0, 0.82) * (1 - collapse);
  }
  private poseLegs(pose: HumanPose, blend: number) {
    const stride = this.stride(pose);
    const bend = pose.crouch * 0.55 + pose.windup * 0.2 + pose.collapse * 0.5;
    for (const [side, shift] of [
      ["R", 0],
      ["L", Math.PI],
    ] as const) {
      const swing = Math.sin(this.phase + shift);
      const lift = Math.max(0, Math.cos(this.phase + shift));
      const thigh = -swing * stride - bend;
      const knee = 0.08 + lift * stride * 1.55 + bend * 1.75;
      const splay = side === "R" ? -0.05 : 0.05;
      this.turn(`thigh${side}`, [thigh, 0, splay], blend);
      this.turn(`shin${side}`, [knee, 0, 0], blend);
      this.turn(`foot${side}`, [-(thigh + knee) * 0.75, 0, 0], blend);
    }
    const bob = Math.abs(Math.cos(this.phase)) * stride * 0.07;
    this.rig.joints.hips.position.y = 0.95 - bend * 0.17 - stride * 0.05 + bob;
  }
  private poseTorso(pose: HumanPose, blend: number) {
    const stride = this.stride(pose);
    const twist = Math.sin(this.phase) * stride * 0.32;
    const breath = Math.sin(this.time * 1.9) * 0.018;
    const lean =
      0.06 +
      pose.speed * 0.035 +
      pose.crouch * 0.42 -
      pose.windup * 0.3 +
      pose.strike * 0.62 -
      pose.stagger * 0.55;
    const coil = pose.windup * -0.55 + pose.strike * 0.6;
    this.turn("hips", [lean * 0.25, -twist, 0], blend);
    this.turn("spine", [lean * 0.45 + breath, twist + coil * 0.45, 0], blend);
    this.turn("chest", [lean * 0.4 - breath, twist + coil * 0.55, 0], blend);
    this.turn("neck", [-lean * 0.4, -coil * 0.4, 0], blend);
    const tilt = Math.sin(this.time * 0.7 + this.offset) * 0.12;
    this.turn(
      "head",
      [-lean * 0.45 - pose.stagger * 0.4, -coil * 0.5, tilt],
      blend,
    );
  }
  private poseArms(pose: HumanPose, blend: number) {
    const stride = this.stride(pose);
    const swing = Math.sin(this.phase) * stride;
    const flail = pose.stagger * 0.9 + pose.collapse * 0.5;
    const carry = { shoulder: -0.32, elbow: -1.05 };
    const raised = { shoulder: -2.75, elbow: -1.0 };
    const struck = { shoulder: -0.55, elbow: -0.25 };
    const aim = (joint: "shoulder" | "elbow") =>
      lerp(
        lerp(carry[joint], raised[joint], smoothstep(pose.windup, 0, 0.75)),
        struck[joint],
        pose.strike,
      );
    this.turn(
      "armR",
      [aim("shoulder") + swing * 0.5, 0, -0.12 - flail * 0.7],
      blend,
    );
    this.turn("forearmR", [aim("elbow"), 0, 0], blend);
    this.turn(
      "armL",
      [
        -swing * 0.9 - pose.windup * 0.9 - pose.crouch * 0.35,
        0,
        0.1 + flail * 0.9,
      ],
      blend,
    );
    this.turn(
      "forearmL",
      [-0.35 - stride * 0.8 - pose.windup * 0.6 - pose.crouch * 0.5, 0, 0],
      blend,
    );
  }
  private poseFall({ collapse }: HumanPose) {
    const fall = collapse * collapse;
    this.rig.body.rotation.x = -fall * 1.5;
    this.rig.body.position.set(0, fall * 0.14, fall * 0.35);
  }
}
