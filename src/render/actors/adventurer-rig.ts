import * as THREE from "three";
import {
  attribute,
  mix,
  mx_noise_float,
  positionGeometry,
  vec3,
} from "three/tsl";
import type { Look } from "../../domain/types";
import { forestMaterial } from "../materials";
import { bodyGeometry, buckleGeometry } from "./adventurer-body";
import { PALETTE } from "./body-pieces";
import { JOINT_NAMES, JOINTS } from "./adventurer-skeleton";
import { bindMeshes, createJoints } from "./joints";
const shapes = new Map<string, THREE.BufferGeometry>();
/** Bodies with the same look use the same shape. */
function shared(name: string, create: () => THREE.BufferGeometry) {
  const known = shapes.get(name);
  if (known) return known;
  const geometry = create();
  shapes.set(name, geometry);
  return geometry;
}
/** Patches of worn leather are this much brighter, and warmer, than the rest. */
const WORN = vec3(1.65, 1.5, 1.25);
const PATCHES_PER_METRE = 13;
/** Skin, cloth and leather. The leather gets rusty patches that move with the body. */
export function clothMaterial() {
  const material = forestMaterial({ vertexColors: true, roughness: 0.82 });
  const place = positionGeometry.mul(PATCHES_PER_METRE);
  const noise = mx_noise_float(place).add(
    mx_noise_float(place.mul(2.7)).mul(0.6),
  );
  const patches = noise.smoothstep(0, 0.45).mul(attribute("wear", "float"));
  material.colorNode = mix(vec3(1), WORN, patches);
  return material;
}
export type Outfit = { look: Look; vest?: string };
/** The main character: boots, vest and rolled sleeves in low-poly shapes. */
export function createAdventurerRig({ look, vest = PALETTE.vest }: Outfit) {
  const group = new THREE.Group();
  /** The whole body inside the group. It tips over when the person falls. */
  const body = new THREE.Group();
  const joints = createJoints(JOINTS[look]);
  body.add(joints.hips);
  group.add(body);
  const meshes = [
    new THREE.SkinnedMesh(
      shared(look + vest, () => bodyGeometry(look, vest)),
      clothMaterial(),
    ),
    new THREE.SkinnedMesh(
      shared(look, () => buckleGeometry(look)),
      forestMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.35 }),
    ),
  ];
  const skeleton = bindMeshes(
    body,
    JOINT_NAMES.map((name) => joints[name]),
    meshes,
  );
  /** Holds tools in the right hand. */
  const grip = new THREE.Group();
  joints.handR.add(grip);
  /** Carries tools on the back while both hands are busy. */
  const holster = new THREE.Group();
  joints.chest.add(holster);
  const dispose = () => {
    skeleton.dispose();
    for (const mesh of meshes) mesh.material.dispose();
    group.removeFromParent();
  };
  return { look, group, body, joints, grip, holster, dispose };
}
export type AdventurerRig = ReturnType<typeof createAdventurerRig>;
