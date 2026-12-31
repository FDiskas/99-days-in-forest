import type { Vector3Tuple } from "three";
import type { Look } from "../../domain/types";
import { SHOULDER_X } from "./body-pieces";
/** The model is drawn 2.2 m tall. This size puts its eyes at the height of the camera. */
export const MODEL_SCALE = 1.66 / 1.87;
const scaled = (x: number, y: number, z: number): Vector3Tuple => [
  x * MODEL_SCALE,
  y * MODEL_SCALE,
  z * MODEL_SCALE,
];
/** The braid of the woman, in units of the model. `end` is relative to its root. */
export const BRAID = {
  root: [0, 1.775, -0.17] as Vector3Tuple,
  middle: [0, 1.55, -0.2] as Vector3Tuple,
  end: { y: -0.44, z: -0.075 },
} as const;
/** The body looks along +Z, so its right side is at negative X. */
const jointsFor = (shoulder: number) =>
  ({
    hips: { parent: null, at: scaled(0, 1.02, 0) },
    chest: { parent: "hips", at: scaled(0, 1.05, 0) },
    head: { parent: "chest", at: scaled(0, 1.62, 0) },
    braid: { parent: "head", at: scaled(...BRAID.root) },
    braidEnd: { parent: "braid", at: scaled(...BRAID.middle) },
    armR: { parent: "chest", at: scaled(-shoulder, 1.54, 0) },
    forearmR: { parent: "armR", at: scaled(-shoulder, 1.275, 0) },
    handR: { parent: "forearmR", at: scaled(-shoulder, 0.93, 0) },
    fingersR: { parent: "handR", at: scaled(-shoulder - 0.015, 0.895, 0) },
    armL: { parent: "chest", at: scaled(shoulder, 1.54, 0) },
    forearmL: { parent: "armL", at: scaled(shoulder, 1.275, 0) },
    handL: { parent: "forearmL", at: scaled(shoulder, 0.93, 0) },
    fingersL: { parent: "handL", at: scaled(shoulder + 0.015, 0.895, 0) },
    thighR: { parent: "hips", at: scaled(-0.14, 1.02, 0) },
    shinR: { parent: "thighR", at: scaled(-0.14, 0.56, 0) },
    footR: { parent: "shinR", at: scaled(-0.14, 0.13, 0) },
    thighL: { parent: "hips", at: scaled(0.14, 1.02, 0) },
    shinL: { parent: "thighL", at: scaled(0.14, 0.56, 0) },
    footL: { parent: "shinL", at: scaled(0.14, 0.13, 0) },
  }) as const;
export const JOINTS = {
  man: jointsFor(SHOULDER_X.man),
  woman: jointsFor(SHOULDER_X.woman),
} satisfies Record<Look, unknown>;
export type JointName = keyof (typeof JOINTS)["man"];
export const JOINT_NAMES = Object.keys(JOINTS.man) as JointName[];
/** Lengths in metres that the movement needs. They are the same for both looks. */
export const LIMBS = {
  hipHeight: 1.02 * MODEL_SCALE,
  /** From the middle of the hips to each leg. */
  hipWidth: 0.14 * MODEL_SCALE,
  thigh: 0.46 * MODEL_SCALE,
  shin: 0.43 * MODEL_SCALE,
  /** From the ankle to the sole, the heel and the toes. */
  ankle: 0.13 * MODEL_SCALE,
  heel: -0.115 * MODEL_SCALE,
  toes: 0.235 * MODEL_SCALE,
  upperArm: 0.265 * MODEL_SCALE,
  forearm: 0.345 * MODEL_SCALE,
  /** Seen from the chest joint. */
  shoulderHeight: 0.49 * MODEL_SCALE,
} as const;
/** From the middle of the chest to each shoulder, in metres. */
export const shoulderWidth = (look: Look) => SHOULDER_X[look] * MODEL_SCALE;
