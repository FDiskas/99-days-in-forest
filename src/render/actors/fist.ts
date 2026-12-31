import * as THREE from "three";
import { PALETTE } from "./body-pieces";
import { bar, loft, mergeBlocks, type Block } from "./block-mesh";
const { skin } = PALETTE;
type Point = THREE.Vector3Tuple;
/** The middle of the wrist, seen from the handle in the fist. */
export const WRIST = new THREE.Vector3(0.052, -0.052, 0.05);
/** One finger closes around a handle that runs along the Y axis. */
function finger(index: number): Block[] {
  const y = 0.042 - index * 0.028;
  const short = index === 3 ? 0.85 : 1;
  const joints: Point[] = [
    [0.05, y, -0.026],
    [0.016, y + 0.002, -0.05 * short],
    [-0.029, y, -0.04 * short],
    [-0.036, y - 0.002, 0.002],
  ];
  return joints.slice(1).map((end, i) => ({
    shape: bar(joints[i]!, end, {
      width: 0.026,
      depth: 0.027 - i * 0.003,
      facing: [-0.3, 0, -1],
    }),
    color: skin,
  }));
}
/** One finger that points away from the wrist. */
function straightFinger(index: number): Block[] {
  const y = 0.042 - index * 0.028;
  const length = [0.088, 0.1, 0.092, 0.07][index]!;
  const spread = (1.5 - index) * 0.006;
  return [
    {
      shape: bar([0.05, y, -0.022], [0.043, y + spread, -0.026 - length], {
        width: 0.025,
        depth: 0.025,
        facing: [-1, 0, 0],
      }),
      color: skin,
    },
  ];
}
/** How many fingers, from the index finger on, are straight. */
const STRAIGHT_FINGERS = { fist: 0, pointing: 1, open: 4 } as const;
export type HandShape = keyof typeof STRAIGHT_FINGERS;
const handBlocks = (shape: HandShape): Block[] => [
  ...[0, 1, 2, 3].flatMap((index) =>
    index < STRAIGHT_FINGERS[shape] ? straightFinger(index) : finger(index),
  ),
  // Back of the hand.
  {
    shape: loft([
      { y: -0.056, rx: 0.028, rz: 0.044, x: 0.05, z: 0.012 },
      { y: 0.02, rx: 0.031, rz: 0.05, x: 0.047, z: 0.002 },
      { y: 0.058, rx: 0.02, rz: 0.036, x: 0.045, z: 0.002 },
    ]),
    color: skin,
  },
  // Thumb.
  {
    shape: bar([0.045, 0.012, 0.042], [0.004, 0.034, 0.044], {
      width: 0.034,
      depth: 0.032,
      facing: [0, 0, 1],
    }),
    color: skin,
  },
  {
    shape: bar([0.008, 0.033, 0.044], [-0.032, 0.036, 0.024], {
      width: 0.029,
      depth: 0.027,
      facing: [0, 0, 1],
    }),
    color: skin,
  },
  // The wrist covers the end of the forearm at every bend.
  {
    shape: loft([
      { y: -0.05, rx: 0.03, rz: 0.03 },
      { y: -0.018, rx: 0.046, rz: 0.046 },
      { y: 0.02, rx: 0.045, rz: 0.045 },
      { y: 0.05, rx: 0.026, rz: 0.026 },
    ]).translate(...WRIST.toArray()),
    color: skin,
  },
];
/**
 * A right hand. A fist is closed around a handle that runs along the Y axis. The
 * knuckles and straight fingers look along -Z, like the edge of a tool.
 */
export const handGeometry = (shape: HandShape) =>
  mergeBlocks(handBlocks(shape));
