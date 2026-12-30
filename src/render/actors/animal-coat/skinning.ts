import * as THREE from "three";
import type { Node } from "three/webgpu";
import {
  If,
  OnObjectUpdate,
  float,
  int,
  ivec2,
  textureLoad,
  vec3,
  vec4,
} from "three/tsl";
import { bones, boneWeights, comb, restNormal, restPosition } from "./geometry";
import { attachedBody } from "./wardrobe";
/**
 * Dual-quaternion skinning. Joints keep their volume, because bones are blended as
 * rotations about the joint. Each bone has five texels: the rotation, the dual part
 * and three rows of a scale map in the space of the resting body.
 */
const TEXELS_PER_BONE = 5;
type Vec3 = Node<"vec3">;
type Vec4 = Node<"vec4">;
const emptyBones = /*@__PURE__*/ new THREE.DataTexture(
  new Float32Array(TEXELS_PER_BONE * 4),
  TEXELS_PER_BONE,
  1,
  THREE.RGBAFormat,
  THREE.FloatType,
);
const boneTexture = /*@__PURE__*/ textureLoad(emptyBones, ivec2(0, 0));
const texel = (bone: Node<"int">, row: number) =>
  boneTexture.load(ivec2(bone.mul(TEXELS_PER_BONE).add(row), 0)) as Vec4;
const rotate = (q: Vec4, v: Vec3) =>
  v.add(q.xyz.cross(q.xyz.cross(v).add(v.mul(q.w))).mul(2));
/** Position, normal and hair direction of the moving body. Call it inside a shader function. */
export function skinnedBody() {
  OnObjectUpdate(({ object }) => {
    boneTexture.value = attachedBody(object!).dqs.tex;
  });
  const rest = vec4(restPosition, 1).toVar();
  const reference = texel(int(bones.x), 0).toVar();
  const scaled = vec3(0).toVar();
  const real = vec4(0).toVar();
  const dual = vec4(0).toVar();
  for (const part of ["x", "y", "z", "w"] as const) {
    const bone = int(bones[part]).toVar();
    const weight = boneWeights[part];
    If(weight.greaterThan(0), () => {
      const row = (index: number) => texel(bone, 2 + index).dot(rest);
      scaled.addAssign(vec3(row(0), row(1), row(2)).mul(weight));
      const rotation = texel(bone, 0).toVar();
      const signed = rotation
        .dot(reference)
        .lessThan(0)
        .select(weight.negate(), weight)
        .toVar();
      real.addAssign(rotation.mul(signed));
      dual.addAssign(texel(bone, 1).mul(signed));
    });
  }
  scaled.divAssign(boneWeights.dot(vec4(1)).max(1e-5));
  const length = real.length().max(1e-6).toVar();
  real.divAssign(length);
  dual.divAssign(length);
  const shift = dual.xyz
    .mul(real.w)
    .sub(real.xyz.mul(dual.w))
    .add(real.xyz.cross(dual.xyz))
    .mul(float(2));
  const normal = rotate(real, restNormal).normalize().toVar();
  const lie = rotate(real, comb).toVar();
  return {
    position: rotate(real, scaled).add(shift).toVar(),
    normal,
    comb: lie
      .sub(normal.mul(lie.dot(normal)))
      .add(1e-6)
      .normalize()
      .toVar(),
  };
}
