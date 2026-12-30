import type { Color, Vector3Like } from "three";
import type { CoatUniforms } from "./wardrobe";
type Span = { x: number; y: number };
export type PaintedEye = {
  center: Vector3Like;
  radius: number;
  color: Color;
};
/** Constants of a species. They are the same for every animal of one look. */
export type CoatStyle = {
  strandDensity: number;
  clumpDensity: number;
  clumpLength: Span;
  raiseLength: Span;
  undercoat: number;
  wind: number;
  furScale: number;
  markColor: Color;
  noseRoughness: number;
  hasNoseMarks: boolean;
  hasNoseTint: boolean;
  /** x: depth in metres to which a skin sinks at a seam, y: share where it ends. */
  seam: Span;
  /** 1 looks up shadows at the root of a hair, 0 at its own place. */
  shadowAtRoot: number;
  eyes: PaintedEye[];
};
export const styleOf = (u: CoatUniforms): CoatStyle => ({
  strandDensity: u.uStrandDensity.value,
  clumpDensity: u.uClumpDensity.value,
  clumpLength: u.uClumpLen.value,
  raiseLength: u.uRaiseLen.value,
  undercoat: u.uUnder.value,
  wind: u.uWind.value,
  furScale: u.uFurScale.value,
  markColor: u.uMarkColor.value,
  noseRoughness: u.uNoseRough.value,
  hasNoseMarks: u.uNoseMarks.value > 0,
  hasNoseTint: u.uNoseTint.value > 0,
  seam: u.uSeam.value,
  shadowAtRoot: u.uShellShadowRoot.value,
  eyes: u.uEyes.value
    .map((eye, i) => ({
      center: { x: eye.x, y: eye.y, z: eye.z },
      radius: eye.w,
      color: u.uEyeTint.value[i]!,
    }))
    .filter(({ radius }) => radius > 0),
});
