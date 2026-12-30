import type * as THREE from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import {
  materialEmissive,
  normalView,
  positionViewDirection,
  uniform,
  vec3,
} from "three/tsl";
/** 1 in full daylight. Shaders use it to switch off light that has no source at night. */
export const daylight = /*@__PURE__*/ uniform(1);
const skyRim = /*@__PURE__*/ normalView
  .dot(positionViewDirection)
  .max(0)
  .oneMinus()
  .pow(3)
  .mul(daylight)
  .mul(vec3(0.008, 0.013, 0.017));
/** A standard material with a faint sky rim and a glow that fades at night. */
export function forestMaterial(
  parameters: THREE.MeshStandardMaterialParameters,
) {
  const material = new MeshStandardNodeMaterial(parameters);
  material.emissiveNode = materialEmissive.mul(daylight).add(skyRim);
  return material;
}
