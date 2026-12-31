import * as THREE from "three";
import type { Look } from "../../domain/types";
import { arms } from "./adventurer-body";
import { clothMaterial } from "./adventurer-rig";
import { mergeBlocks } from "./block-mesh";
import { ARM_GIRTH, SHOULDER_X } from "./body-pieces";
import { handGeometry, WRIST, type HandShape } from "./fist";
import { reachFor } from "./limb-reach";
type SideName = "R" | "L";
const HAND_SHAPES: HandShape[] = ["fist", "pointing", "open"];
/** Lengths of the arm in units of the model, as in the shapes of the body. */
const SHOULDER_LEVEL = 1.54;
const UPPER_ARM = 0.265;
const FOREARM = 0.3;
/** Arms in front of the eyes are drawn a little larger than those of the body. */
const VIEW_SCALE = 1.08;
export const VIEW_ARM = {
  upper: UPPER_ARM * VIEW_SCALE,
  lower: FOREARM * VIEW_SCALE,
} as const;
/** An arm that is almost straight pulls its shoulder to the front. */
const EASY_REACH = (VIEW_ARM.upper + VIEW_ARM.lower) * 0.94;
/** The fist looks along the edge of a tool. Its wrist is on this side of the handle. */
const WRIST_AZIMUTH = Math.atan2(WRIST.x, WRIST.z);
const LARGEST_GRIP_TURN = 1.1;
const GRIP_TURN_SHARE = 0.75;
const up = new THREE.Vector3(0, 1, 0);
export type ArmPose = {
  shoulder: THREE.Vector3;
  /** Where the fist holds the handle, and how the handle is turned. */
  hand: THREE.Vector3;
  tool: THREE.Quaternion;
  elbow: THREE.Vector3;
};
/** The shape of one bone of the body, with its joint at the origin. */
function partOf(look: Look, joint: string, level: number) {
  const sign = joint.endsWith("R") ? -1 : 1;
  const pieces = arms(look).filter((piece) => piece.joint === joint);
  return mergeBlocks(pieces)
    .translate(-sign * SHOULDER_X[look], level - SHOULDER_LEVEL, 0)
    .scale(VIEW_SCALE, VIEW_SCALE, VIEW_SCALE);
}
/** Turns a right hand into a left one. The order of the corners keeps faces outside. */
function mirrored(geometry: THREE.BufferGeometry) {
  geometry.scale(-1, 1, 1);
  for (const attribute of Object.values(geometry.attributes)) {
    const { array, itemSize } = attribute;
    for (let i = 0; i < array.length; i += itemSize * 3)
      for (let j = 0; j < itemSize; j++) {
        const kept = array[i + itemSize + j]!;
        array[i + itemSize + j] = array[i + itemSize * 2 + j]!;
        array[i + itemSize * 2 + j] = kept;
      }
  }
  return geometry;
}
/**
 * One arm of the first person view. It is always whole: the elbow and the wrist
 * are calculated from the shoulder and the hand, and the shoulder follows a hand
 * that goes too far.
 */
export class ViewArm {
  readonly object = new THREE.Group();
  private readonly upper: THREE.Mesh;
  private readonly lower: THREE.Mesh;
  /** The hand in all its shapes. Only one of them is visible. */
  private readonly hand = new THREE.Group();
  private readonly wrist: THREE.Vector3;
  private readonly sign: 1 | -1;
  constructor(look: Look, side: SideName) {
    this.sign = side === "R" ? 1 : -1;
    const material = clothMaterial();
    const [girth] = ARM_GIRTH[look];
    const handScale = VIEW_SCALE * (0.5 + girth / 2);
    this.wrist = WRIST.clone().multiplyScalar(handScale);
    this.wrist.x *= this.sign;
    this.upper = new THREE.Mesh(partOf(look, `arm${side}`, 0), material);
    this.lower = new THREE.Mesh(
      partOf(look, `forearm${side}`, UPPER_ARM),
      material,
    );
    for (const shape of HAND_SHAPES) {
      const right = handGeometry(shape).scale(handScale, handScale, handScale);
      const mesh = new THREE.Mesh(
        side === "R" ? right : mirrored(right),
        material,
      );
      mesh.name = shape;
      this.hand.add(mesh);
    }
    this.object.add(this.upper, this.lower, this.hand);
    this.object.traverse((part) => (part.frustumCulled = false));
    this.shape("fist");
  }
  shape(shape: HandShape) {
    for (const mesh of this.hand.children) mesh.visible = mesh.name === shape;
  }
  pose({ shoulder, hand, tool, elbow }: ArmPose) {
    const { upper, lower } = this;
    const grip = tool
      .clone()
      .multiply(this.gripTurn({ shoulder, hand, tool, elbow }));
    this.hand.position.copy(hand);
    this.hand.quaternion.copy(grip);
    const wrist = this.wrist.clone().applyQuaternion(grip).add(hand);
    const root = shoulder.clone();
    const missing = wrist.distanceTo(root) - EASY_REACH;
    if (missing > 0)
      root.addScaledVector(wrist.clone().sub(root).normalize(), missing);
    const turns = reachFor(
      { root, ...VIEW_ARM, fold: "front" },
      { end: wrist, pole: elbow },
    );
    upper.position.copy(root);
    upper.quaternion.copy(turns.upper);
    lower.position.copy(turns.joint);
    lower.quaternion.copy(turns.lower);
    return { shoulder: root, elbow: turns.joint, wrist };
  }
  /** Turns the fist around the handle, so that its wrist looks to the elbow. */
  private gripTurn({ shoulder, hand, tool, elbow }: ArmPose) {
    const toElbow = shoulder
      .clone()
      .addScaledVector(elbow, VIEW_ARM.upper * 0.6)
      .sub(hand)
      .applyQuaternion(tool.clone().invert())
      .normalize();
    const across = Math.hypot(toElbow.x, toElbow.z);
    const azimuth = Math.atan2(toElbow.x, toElbow.z);
    const missing = Math.atan2(
      Math.sin(azimuth - this.sign * WRIST_AZIMUTH),
      Math.cos(azimuth - this.sign * WRIST_AZIMUTH),
    );
    const turn = THREE.MathUtils.clamp(
      missing * GRIP_TURN_SHARE,
      -LARGEST_GRIP_TURN,
      LARGEST_GRIP_TURN,
    );
    return new THREE.Quaternion().setFromAxisAngle(up, turn * across);
  }
}
