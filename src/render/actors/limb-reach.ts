import { Matrix4, Quaternion, Vector3 } from "three";
type Limb = {
  /** The shoulder or the hip. */
  root: Vector3;
  upper: number;
  lower: number;
  /** An elbow folds the lower part to the front of the body, a knee to its back. */
  fold: "front" | "back";
};
type Reach = {
  /** Where the hand or the ankle has to be. */
  end: Vector3;
  /** The side to which the elbow or the knee points. */
  pole: Vector3;
};
/** A completely straight limb would leave the bend of its joint undefined. */
export const LONGEST_REACH = 0.998;
const { sqrt } = Math;
/** A bone hangs along -Y in its rest pose. `right` is the axis on which the joint bends. */
function hangAlong(direction: Vector3, right: Vector3) {
  const up = direction.clone().negate();
  const front = new Vector3().crossVectors(right, up);
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(right, up, front),
  );
}
/**
 * Bends an arm or a leg so that its end arrives at a point. A point out of reach
 * gets a stretched limb that aims at it. The turns are relative to the space of the root.
 */
export function reachFor(
  { root, upper, lower, fold }: Limb,
  { end, pole }: Reach,
) {
  const line = end.clone().sub(root);
  const shortest = Math.abs(upper - lower) + 1e-3;
  const longest = (upper + lower) * LONGEST_REACH;
  const length = Math.min(longest, Math.max(shortest, line.length()));
  line.normalize();
  const side = new Vector3().crossVectors(line, pole).normalize();
  const outwards = new Vector3().crossVectors(side, line);
  const along = (upper ** 2 - lower ** 2 + length ** 2) / (2 * length);
  const aside = sqrt(Math.max(0, upper ** 2 - along ** 2));
  const toJoint = line
    .clone()
    .multiplyScalar(along)
    .addScaledVector(outwards, aside);
  const joint = root.clone().add(toJoint);
  const toEnd = line.multiplyScalar(length).sub(toJoint);
  const right = fold === "front" ? side : side.negate();
  return {
    upper: hangAlong(toJoint.normalize(), right),
    lower: hangAlong(toEnd.normalize(), right),
    /** The place of the elbow or the knee. */
    joint,
  };
}
