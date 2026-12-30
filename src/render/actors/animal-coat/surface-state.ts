import type { Node } from "three/webgpu";
import { float, vec3, vec4 } from "three/tsl";
/** The look of one point of the animal. The surface code writes it and the lighting reads it. */
export function createSurface(frame: {
  normal: Node<"vec3">;
  strand: Node<"vec3">;
  tangent: Node<"vec3">;
}) {
  return {
    /** Normal with all bumps, in view space like every direction here. */
    normal: frame.normal.toVar(),
    /** Normal of the wet film over the bumps. */
    filmNormal: frame.normal.toVar(),
    strand: frame.strand.toVar(),
    tangent: frame.tangent.toVar(),
    albedo: vec3(0).toVar(),
    /** 1 for hair, 0 for bare surfaces. */
    isHair: float(1).toVar(),
    height: float(0).toVar(),
    occlusion: float(1).toVar(),
    ambientOcclusion: float(1).toVar(),
    random: float(0.5).toVar(),
    tuft: vec4(0.5).toVar(),
    /** Strength of the light that shines through hair at the outline. */
    edge: float(0).toVar(),
    roughness: float(0.5).toVar(),
    wrap: float(0).toVar(),
    film: float(0).toVar(),
    anisotropy: float(0).toVar(),
    translucency: float(0).toVar(),
    reflectance: vec3(0.04).toVar(),
    scatter: vec3(0).toVar(),
    /** Final factor on the colour. */
    gain: float(1).toVar(),
  };
}
export type Surface = ReturnType<typeof createSurface>;
