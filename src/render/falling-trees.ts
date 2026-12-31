import * as THREE from "three";
import { heightAt, towards } from "../domain/math";
import type { Tree, TreeKind, Vec2 } from "../domain/types";
import type { TreeGeometry } from "./tree-geometry";
import { FALL_SECONDS, GONE_SECONDS, leanAfter, sinkAfter } from "./tree-fall";
import type { TreeMaterials } from "./tree-materials";
/** Metres to the middle of the crown of a tree of scale 1. */
const CROWN_DISTANCE = 6;
/** The lying trunk keeps this distance to the ground, because branches carry it. */
const LYING_LIFT = 0.05;
const SINK_DEPTH = 1.6;
/** The body of one tree, as it stood before the last blow. */
export type TreeBody = {
  tree: Tree;
  shape: TreeGeometry;
  /** Turn and size of the standing tree. */
  matrix: THREE.Matrix4;
  color?: THREE.Color;
};
export type Landing = { crown: Vec2; size: number };
type Falling = {
  /** Turns around the foot of the tree. */
  pivot: THREE.Group;
  axis: THREE.Vector3;
  lying: number;
  age: number;
  hasLanded: boolean;
  landing: Landing;
  foot: number;
};
/** Trees between their last blow and their disappearance. */
export class FallingTrees {
  private falling: Falling[] = [];
  constructor(
    private readonly scene: THREE.Scene,
    private readonly seed: number,
    private readonly materials: TreeMaterials,
  ) {}
  fell(body: TreeBody, heading: number) {
    const { tree } = body;
    const { x, z } = tree.position;
    const foot = heightAt(x, z, this.seed);
    const reach = CROWN_DISTANCE * tree.scale;
    const crown = towards(tree.position, heading, reach);
    const rise = heightAt(crown.x, crown.z, this.seed) - foot;
    const pivot = this.bodyOf(body);
    pivot.position.set(x, foot, z);
    this.scene.add(pivot);
    this.falling.push({
      pivot,
      axis: new THREE.Vector3(Math.cos(heading), 0, -Math.sin(heading)),
      lying: Math.PI / 2 - Math.atan2(rise + LYING_LIFT, reach),
      age: 0,
      hasLanded: false,
      landing: { crown, size: tree.scale },
      foot,
    });
  }
  private bodyOf({ tree, shape, matrix, color }: TreeBody) {
    const { bark, leaves } = this.materials[tree.kind as TreeKind];
    const pivot = new THREE.Group();
    const place = matrix.clone().setPosition(0, 0, 0);
    for (const [geometry, material] of [
      [shape.trunk, bark],
      [shape.foliage, leaves],
    ] as const) {
      const mesh = new THREE.InstancedMesh(geometry, material, 1);
      mesh.setMatrixAt(0, place);
      if (geometry === shape.foliage && color) mesh.setColorAt(0, color);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      pivot.add(mesh);
    }
    return pivot;
  }
  /** Returns the trees that hit the ground in this frame. */
  update(dt: number): Landing[] {
    const landings: Landing[] = [];
    for (const tree of this.falling) {
      tree.age += dt;
      const { pivot, axis, age, lying, foot, landing } = tree;
      pivot.quaternion.setFromAxisAngle(axis, leanAfter(age, lying));
      pivot.position.y = foot - sinkAfter(age) * SINK_DEPTH * landing.size;
      if (!tree.hasLanded && age >= FALL_SECONDS) {
        tree.hasLanded = true;
        landings.push(landing);
      }
      if (age >= GONE_SECONDS) this.remove(pivot);
    }
    this.falling = this.falling.filter(({ age }) => age < GONE_SECONDS);
    return landings;
  }
  /** The shapes and materials belong to the standing trees. */
  private remove(pivot: THREE.Group) {
    pivot.removeFromParent();
    for (const mesh of pivot.children)
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
  }
}
