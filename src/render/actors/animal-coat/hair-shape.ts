import type { Node } from "three/webgpu";
import { float, vec3 } from "three/tsl";
import { animalTime, hackles, hairForce } from "./animal-values";
import { restPosition } from "./geometry";
import { hash13 } from "./noise";
type Float = Node<"float">;
type Vec3 = Node<"vec3">;
/** Shares of the hair length by which a tip rises from the skin and slides along it. */
const LIFT = 0.5;
const SLIDE = 0.85;
const FLUTTER_CELLS_PER_METRE = 60;
type Hair = {
  normal: Vec3;
  comb: Vec3;
  length: Float;
  /** 0 at the root, 1 at the tip. */
  height: Float;
  raiseLength: { x: number; y: number };
  wind: number;
};
/** Gravity, speed and wind bend the hair, but never into the skin. */
function bend({ normal, wind }: Hair) {
  const phase = hash13(restPosition.mul(FLUTTER_CELLS_PER_METRE).floor()).mul(
    Math.PI * 2,
  );
  const flutter = vec3(
    animalTime.mul(7).add(phase).sin(),
    0,
    animalTime.mul(5.3).add(phase.mul(1.3)).cos(),
  ).mul(wind * 0.25);
  const force = hairForce.add(flutter).toVar();
  return force.sub(normal.mul(force.dot(normal).min(0)).mul(0.9)).toVar();
}
/** Offset from the root and direction of a hair at one height. */
export function hairAt(hair: Hair) {
  const { normal, comb, length, height: h, raiseLength } = hair;
  const force = bend(hair);
  const raise = hackles
    .mul(length.smoothstep(float(raiseLength.x), float(raiseLength.y)))
    .toVar();
  const up = raise.mul(0.45).add(LIFT);
  const along = raise.mul(-0.55).add(1).mul(SLIDE);
  const sway = raise.mul(-0.6).add(1);
  const offset = normal
    .mul(up.mul(h))
    .add(comb.mul(along).mul(h.mul(h).mul(0.6).add(h.mul(0.4))))
    .add(force.mul(sway).mul(h.mul(h)))
    .mul(length);
  const direction = normal
    .mul(up)
    .add(comb.mul(along).mul(h.mul(1.2).add(0.4)))
    .add(force.mul(sway).mul(h.mul(2)))
    .normalize();
  return { offset, direction };
}
