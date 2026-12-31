import type { Node } from "three/webgpu";
import {
  convertToTexture,
  float,
  mix,
  saturation,
  screenSize,
  screenUV,
  vec2,
  vec4,
} from "three/tsl";
import { gaussianBlur } from "three/addons/tsl/display/GaussianBlurNode.js";
/** Shares of the height of the picture. */
const FOCUS = { middle: 0.52, sharpHalf: 0.07, fade: 0.36 } as const;
/** Largest radius of the blur as a share of the height of the picture. */
const BLUR_RADIUS = 0.028;
const BLUR_SIGMA = 7;
/** Texels that the kernel of this sigma reaches. */
const KERNEL_REACH = 2 + 2 * BLUR_SIGMA;
/** Painted models have stronger colours and harder light than a real forest. */
const PAINT = { saturation: 1.18, contrast: 1.12, middleGrey: 0.18 } as const;
/** A very bright flame would cover the whole blurred part. */
const BRIGHTEST = 6;
/**
 * Makes the picture look like a photograph of a small model: only a strip across the
 * middle is sharp, like in the lens of a tilt-shift camera.
 */
export function tiltShift(image: Node<"vec3">) {
  const source = convertToTexture(vec4(image.min(BRIGHTEST), 1));
  const blur = screenUV.y
    .sub(FOCUS.middle)
    .abs()
    .sub(FOCUS.sharpHalf)
    .div(FOCUS.fade)
    .saturate();
  const stride = blur.mul(screenSize.y).mul(BLUR_RADIUS / KERNEL_REACH);
  const lens = gaussianBlur(source, vec2(stride), BLUR_SIGMA);
  const painted = saturation(lens.rgb, float(PAINT.saturation));
  const contrasted = painted
    .max(0)
    .div(PAINT.middleGrey)
    .pow(PAINT.contrast)
    .mul(PAINT.middleGrey);
  return {
    color: mix(painted, contrasted, 0.85).max(0),
    dispose: () => lens.dispose(),
  };
}
