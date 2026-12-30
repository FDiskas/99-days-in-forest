import * as THREE from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import {
  positionGeometry,
  positionLocal,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
} from "three/tsl";
import type { TreeKind } from "../domain/types";
import { keepCrownNormals, pbr, texture } from "./assets";
import { birchBarkMaps } from "./birch-bark";
import { forestMaterial } from "./materials";
import { SPECIES } from "./tree-species";

export type TreeMaterials = Record<
  TreeKind,
  { bark: THREE.Material; leaves: THREE.Material }
>;
/** Metres that the tip of a leaf card moves in the crown of a full-grown tree. */
const WIND_STRENGTH = 0.13;
/** Radians per second of the slowest movement. */
const WIND_FREQUENCY = 0.6;
/** Metres above the ground where the wind blows with full strength. */
const OPEN_AIR = 9;
/** Seconds. The view moves this clock, so the wind stops together with the game. */
export const windTime = /*@__PURE__*/ uniform(0);
/** 1 in calm weather. A storm bends the crowns further. */
export const windForce = /*@__PURE__*/ uniform(1);

/**
 * The wind of ez-tree in TSL. Each card turns around its fixed stem. Waves of
 * the position replace the simplex noise of the original, which costs more.
 */
function sway() {
  const phase = sin(positionLocal.x.mul(0.21))
    .add(sin(positionLocal.z.mul(0.17)))
    .add(positionLocal.y.mul(0.3));
  const beat = windTime.mul(WIND_FREQUENCY);
  const gust = sin(beat.add(phase))
    .mul(0.5)
    .add(sin(beat.mul(2).add(phase.mul(1.3))).mul(0.3))
    .add(sin(beat.mul(5).add(phase.mul(1.5))).mul(0.2));
  const exposure = smoothstep(0, OPEN_AIR, positionGeometry.y);
  const reach = uv()
    .y.mul(exposure)
    .mul(gust)
    .mul(windForce)
    .mul(WIND_STRENGTH);
  return vec3(reach, 0, reach);
}
function leafMaterial(kind: TreeKind, map: THREE.Texture) {
  const { tint, alphaTest } = SPECIES[kind].options.leaves;
  const material: MeshStandardNodeMaterial = keepCrownNormals(
    forestMaterial({
      map,
      color: tint,
      alphaTest,
      side: THREE.DoubleSide,
      roughness: 0.9,
      emissive: "#53694a",
      emissiveIntensity: 0.05,
    }),
  );
  material.positionNode = positionLocal.add(sway());
  return material;
}
export function treeMaterials(seed: number): TreeMaterials {
  const coniferBark = forestMaterial({
    ...pbr("bark"),
    roughness: 1,
    normalScale: new THREE.Vector2(0.8, 0.8),
  });
  const needles = texture("pine-leaves");
  return {
    pine: { bark: coniferBark, leaves: leafMaterial("pine", needles) },
    spruce: { bark: coniferBark, leaves: leafMaterial("spruce", needles) },
    birch: {
      bark: forestMaterial({ ...birchBarkMaps(seed + 4), roughness: 0.92 }),
      leaves: leafMaterial("birch", texture("aspen-leaves")),
    },
  };
}
