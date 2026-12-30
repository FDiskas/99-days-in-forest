import { distance, lineDistance } from "./math";
import type { Vec2 } from "./types";
/** A straight line between two points on the map. */
export type Segment = { a: Vec2; b: Vec2 };
/** Positive when c lies on one side of the line a-b, negative on the other. */
const side = (a: Vec2, b: Vec2, c: Vec2) =>
  (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
export const crosses = (one: Segment, other: Segment) =>
  side(one.a, one.b, other.a) * side(one.a, one.b, other.b) < 0 &&
  side(other.a, other.b, one.a) * side(other.a, other.b, one.b) < 0;
export const gapToPoint = (point: Vec2, { a, b }: Segment) =>
  lineDistance(point, a, b);
export const gapBetween = (one: Segment, other: Segment) =>
  crosses(one, other)
    ? 0
    : Math.min(
        gapToPoint(one.a, other),
        gapToPoint(one.b, other),
        gapToPoint(other.a, one),
        gapToPoint(other.b, one),
      );
export function closestPoint(point: Vec2, { a, b }: Segment): Vec2 {
  const length = distance(a, b);
  if (!length) return a;
  const x = (b.x - a.x) / length,
    z = (b.z - a.z) / length;
  const along = Math.max(
    0,
    Math.min(length, (point.x - a.x) * x + (point.z - a.z) * z),
  );
  return { x: a.x + x * along, z: a.z + z * along };
}
