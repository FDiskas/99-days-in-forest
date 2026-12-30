import { Matrix3 } from "three";
import type { Node } from "three/webgpu";
import { Fn, uniform } from "three/tsl";
export const EXPOSURE = 1.04;
/** three.js divides the exposure by this factor before it applies the ACES curve. */
const ACES_EXPOSURE_BIAS = 0.6;
const BRIGHTEST_INVERTIBLE = 0.96;
const fromAcesOutput = /*@__PURE__*/ new Matrix3()
  .set(
    1.60475,
    -0.53108,
    -0.07367,
    -0.10208,
    1.10813,
    -0.00605,
    -0.00327,
    -0.07276,
    1.07602,
  )
  .invert();
const fromAcesInput = /*@__PURE__*/ new Matrix3()
  .set(
    0.59719,
    0.35458,
    0.04823,
    0.076,
    0.90834,
    0.01566,
    0.0284,
    0.13383,
    0.83777,
  )
  .invert();
/**
 * Inverse of the ACES tone mapping. WebGPURenderer tone maps the finished image,
 * so a sky or fog colour that must reach the screen unchanged goes through this first.
 */
export const beforeToneMapping = /*@__PURE__*/ Fn(([color]: [Node<"vec3">]) => {
  const y = uniform(fromAcesOutput)
    .mul(color.min(BRIGHTEST_INVERTIBLE))
    .max(0)
    .toVar();
  // Solves y = (v(v + a) - b) / (v(cv + d) + e) for v.
  const quadratic = y.mul(-0.983729).add(1);
  const linear = y.mul(-0.432951).add(0.0245786);
  const constant = y.mul(-0.238081).sub(0.000090537);
  const root = linear
    .mul(linear)
    .sub(quadratic.mul(constant).mul(4))
    .max(0)
    .sqrt()
    .sub(linear)
    .div(quadratic.mul(2));
  return uniform(fromAcesInput)
    .mul(root)
    .max(0)
    .mul(ACES_EXPOSURE_BIAS / EXPOSURE);
});
