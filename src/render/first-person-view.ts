import * as THREE from "three";
import { RUN_SPEED } from "../domain/constants";
import { angleDelta } from "../domain/math";
import type { Look, Player, SwingResult } from "../domain/types";
import { runShare } from "./actors/gait";
import {
  NO_SIGN,
  signAt,
  VIEW_PATHS,
  type Sign,
  type SignMoment,
} from "./actors/left-arm-signs";
import { Spring } from "./actors/spring";
import {
  mixHolds,
  supportPoint,
  type Blow,
  type Hold,
} from "./actors/tool-holds";
import { ViewArm } from "./actors/view-arm";
import {
  holdsOf,
  LEFT_HAND_REST,
  SHOULDER_IN_VIEW,
  SIGN_HANDS,
  viewHoldAt,
} from "./first-person-holds";
import { ToolSet } from "./tool-set";
export type ToolFrame = {
  dt: number;
  /** Metres per second. */
  speed: number;
};
/** Radians of a stride for each metre. The camera bobs at the same rate. */
const STRIDE_PER_METRE = 1.75;
const BOB_SMOOTHING = 9;
const HOLD_SMOOTHING = 40;
/** While running the hands sink and tip forward by this much. */
const RUN_DIP = { height: 0.05, tilt: 0.16 } as const;
/** Hands arrive a little after a quick look to the side: weight for each radian per second. */
const LAG = { pace: 13, damping: 0.7 } as const;
const LAG_SHARE = 0.022;
export const LARGEST_LAG = 0.11;
/** A new tool comes up from below the picture. */
const DRAW_SECONDS = 0.28;
const DRAW_DEPTH = 0.45;
const BREATH = { pace: 1.7, height: 0.005 } as const;
const LEFT_ELBOW = new THREE.Vector3(0.6, -0.75, -0.1);
const RIGHT_ELBOW = new THREE.Vector3(-0.6, -0.75, -0.1);
const RIGHT_SHOULDER = SHOULDER_IN_VIEW.clone().multiply(
  new THREE.Vector3(-1, 1, 1),
);
const { clamp } = THREE.MathUtils;
/** Both arms of the player with the tool, as the player sees them. */
export class FirstPersonView {
  /** Looks to the front like the body, while the camera looks along -Z. */
  readonly group = new THREE.Group();
  private readonly tools = new ToolSet();
  private readonly right: ViewArm;
  private readonly left: ViewArm;
  private hold: Hold;
  private blow: Blow = { sinceSwing: Infinity, result: "air" };
  private sign: SignMoment = NO_SIGN;
  private sinceDraw = Infinity;
  private slot: Player["slot"] | null = null;
  private pace = 0;
  private stride = 0;
  private time = 0;
  private gaze: { yaw: number; pitch: number } | null = null;
  private readonly lagAcross = new Spring(LAG);
  private readonly lagUp = new Spring(LAG);
  constructor(camera: THREE.Camera, look: Look) {
    this.right = new ViewArm(look, "R");
    this.left = new ViewArm(look, "L");
    this.hold = holdsOf({ slot: 4, spear: 0 }).carry;
    this.group.rotation.order = "YXZ";
    this.group.add(this.tools.group, this.right.object, this.left.object);
    // The body of the player already throws the shadow of the arms and the tool.
    this.group.traverse((object) => (object.castShadow = false));
    camera.add(this.group);
  }
  swing(result: SwingResult) {
    this.blow = { sinceSwing: 0, result };
  }
  show(sign: Sign) {
    this.sign = { sign, since: 0 };
  }
  toolPose() {
    const { x } = new THREE.Euler().setFromQuaternion(
      this.tools.group.quaternion,
    );
    return { x, visible: this.group.visible };
  }
  update(player: Player, { dt, speed }: ToolFrame) {
    this.group.visible = !player.thirdPerson && player.condition === "up";
    this.time += dt;
    this.blow.sinceSwing += dt;
    this.sign = { ...this.sign, since: this.sign.since + dt };
    this.sinceDraw += dt;
    if (player.slot !== this.slot) {
      this.sinceDraw = this.slot === null ? Infinity : 0;
      this.slot = player.slot;
    }
    this.tools.show(player);
    const goal = viewHoldAt(player, this.blow);
    const isDrawn = this.sinceDraw === 0;
    const blend = isDrawn ? 1 : 1 - Math.exp(-HOLD_SMOOTHING * dt);
    this.hold = mixHolds(this.hold, goal, blend);
    this.poseArms();
    this.moveWithBody(player, { dt, speed });
  }
  private poseArms() {
    const { hold, tools } = this;
    tools.group.position.copy(hold.hand);
    tools.group.quaternion.copy(hold.tool);
    this.right.pose({
      shoulder: RIGHT_SHOULDER,
      hand: hold.hand,
      tool: hold.tool,
      elbow: RIGHT_ELBOW.clone().add(hold.elbow).multiplyScalar(0.5),
    });
    this.poseLeftArm();
  }
  /** The left hand helps with a long tool, and leaves it for a sign. */
  private poseLeftArm() {
    const { hold, left } = this;
    const isHelping = hold.supportGrasp > 0.5;
    const signal = signAt(this.sign, 0, VIEW_PATHS);
    left.object.visible = isHelping || signal !== null;
    if (!left.object.visible) return;
    const hand = isHelping ? supportPoint(hold) : LEFT_HAND_REST.clone();
    const tool = hold.tool.clone();
    const { shape, turn } = SIGN_HANDS[this.sign.sign];
    if (signal) {
      hand.lerp(signal.hand, signal.share);
      if (isHelping) tool.slerp(turn, signal.share);
      else tool.copy(turn);
    }
    const isShown = signal !== null && (!isHelping || signal.share > 0.5);
    left.shape(isShown ? shape : "fist");
    left.pose({ shoulder: SHOULDER_IN_VIEW, hand, tool, elbow: LEFT_ELBOW });
  }
  private moveWithBody({ yaw, pitch }: Player, { dt, speed }: ToolFrame) {
    const { group } = this;
    this.stride += speed * dt * STRIDE_PER_METRE;
    this.pace += (speed - this.pace) * (1 - Math.exp(-BOB_SMOOTHING * dt));
    const bob = Math.min(1, this.pace / RUN_SPEED);
    const isStriking = this.blow.sinceSwing < 0.4;
    const run = isStriking ? 0 : runShare(this.pace);
    const last = this.gaze ?? { yaw, pitch };
    this.gaze = { yaw, pitch };
    const turned = dt ? angleDelta(yaw, last.yaw) / dt : 0;
    const nodded = dt ? (pitch - last.pitch) / dt : 0;
    const lagOf = (rate: number) =>
      clamp(rate * LAG_SHARE, -LARGEST_LAG, LARGEST_LAG);
    const across = this.lagAcross.update(lagOf(turned), dt);
    const up = this.lagUp.update(lagOf(nodded), dt);
    const drawn = Math.min(1, this.sinceDraw / DRAW_SECONDS);
    const hidden = (1 - drawn) ** 2;
    group.position.set(
      Math.sin(this.stride) * 0.022 * bob,
      Math.sin(this.time * BREATH.pace) * BREATH.height -
        Math.abs(Math.cos(this.stride)) * 0.03 * bob -
        run * RUN_DIP.height -
        hidden * DRAW_DEPTH,
      0,
    );
    group.rotation.set(run * RUN_DIP.tilt + up, Math.PI - across, 0);
  }
}
