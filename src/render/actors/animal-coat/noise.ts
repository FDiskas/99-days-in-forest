import type { Node } from "three/webgpu";
import { Fn, float, fract, mix, vec3 } from "three/tsl";
/** Hashes and noise of the procedural-animals coat (MIT), rewritten for node materials. */
type Float = Node<"float">;
type Vec2 = Node<"vec2">;
type Vec3 = Node<"vec3">;
export const hash12 = /*@__PURE__*/ Fn(([p]: [Vec2]) => {
  const q = fract(p.xyx.mul(0.1031)).toVar();
  q.addAssign(q.dot(q.yzx.add(33.33)));
  return q.x.add(q.y).mul(q.z).fract();
}).setLayout({
  name: "coatHash12",
  type: "float",
  inputs: [{ name: "p", type: "vec2" }],
});
export const hash22 = /*@__PURE__*/ Fn(([p]: [Vec2]) => {
  const q = fract(p.xyx.mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  q.addAssign(q.dot(q.yzx.add(33.33)));
  return q.xx.add(q.yz).mul(q.zy).fract();
}).setLayout({
  name: "coatHash22",
  type: "vec2",
  inputs: [{ name: "p", type: "vec2" }],
});
export const hash13 = /*@__PURE__*/ Fn(([p]: [Vec3]) => {
  const q = fract(p.mul(0.1031)).toVar();
  q.addAssign(q.dot(q.zyx.add(31.32)));
  return q.x.add(q.y).mul(q.z).fract();
}).setLayout({
  name: "coatHash13",
  type: "float",
  inputs: [{ name: "p", type: "vec3" }],
});
export const hash33 = /*@__PURE__*/ Fn(([p]: [Vec3]) => {
  const q = fract(p.mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  q.addAssign(q.dot(q.yxz.add(33.33)));
  return q.xxy.add(q.yxx).mul(q.zyx).fract();
}).setLayout({
  name: "coatHash33",
  type: "vec3",
  inputs: [{ name: "p", type: "vec3" }],
});
export const valueNoise = /*@__PURE__*/ Fn(([p]: [Vec3]) => {
  const cell = p.floor().toVar();
  const t = p.fract().toVar();
  const f = t.mul(t).mul(t.mul(-2).add(3)).toVar();
  const corner = (x: number, y: number, z: number) =>
    hash13(cell.add(vec3(x, y, z)));
  const layer = (z: number) =>
    mix(
      mix(corner(0, 0, z), corner(1, 0, z), f.x),
      mix(corner(0, 1, z), corner(1, 1, z), f.x),
      f.y,
    );
  return mix(layer(0), layer(1), f.z);
}).setLayout({
  name: "coatNoise",
  type: "float",
  inputs: [{ name: "p", type: "vec3" }],
});
const cellBorderDistance = (f: Vec3) => {
  const near = f.min(f.oneMinus());
  return near.x.min(near.y).min(near.z);
};
/**
 * Noise stretched along a direction of the body at rest. Two sets of 4 cm anchor
 * cells are cross-faded, so that a curved flow of hair does not shear the pattern.
 */
export const streak = /*@__PURE__*/ Fn(
  ([p, along, frequency, stretch]: [Vec3, Vec3, Float, Float]) => {
    const grid = p.mul(25).toVar();
    const nearA = cellBorderDistance(grid.fract()).toVar();
    const nearB = cellBorderDistance(grid.add(0.5).fract()).toVar();
    const anchorA = grid.floor().mul(0.04);
    const anchorB = grid.add(0.5).floor().sub(0.5).mul(0.04);
    const squeeze = frequency.mul(float(1).sub(float(1).div(stretch)));
    const sample = (anchor: Vec3, shift: number) =>
      valueNoise(
        p
          .mul(frequency)
          .sub(along.mul(p.sub(anchor).dot(along).mul(squeeze)))
          .add(shift),
      );
    const a2 = nearA.mul(nearA);
    const share = a2.div(a2.add(nearB.mul(nearB)).add(1e-6)).toVar();
    const contrast = share
      .mul(share)
      .add(share.oneMinus().mul(share.oneMinus()))
      .sqrt();
    return mix(sample(anchorB, 17.3), sample(anchorA, 0), share)
      .sub(0.5)
      .div(contrast)
      .add(0.5);
  },
).setLayout({
  name: "coatStreak",
  type: "float",
  inputs: [
    { name: "p", type: "vec3" },
    { name: "along", type: "vec3" },
    { name: "frequency", type: "float" },
    { name: "stretch", type: "float" },
  ],
});
/** Fades from 1 to 0 while `x` goes from `clear` to `gone`. */
export const falling = (x: Float, gone: number, clear: number) =>
  x.smoothstep(float(clear), float(gone)).oneMinus();
export const rising = (x: Float, from: number, to: number) =>
  x.smoothstep(float(from), float(to));
export const luminance = (color: Vec3) =>
  color.dot(vec3(0.2126, 0.7152, 0.0722));
