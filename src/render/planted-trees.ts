import * as THREE from "three";
import { distance, heightAt, rng } from "../domain/math";
import { growthOf } from "../domain/rules";
import { PLANTED_TREE } from "../domain/constants";
import type { Simulation } from "../domain/simulation";
import type { Plant } from "../domain/types";
import { leafColor } from "./leaf-color";
import { TreeModel, type TreeDetail } from "./tree-geometry";
import type { TreeMaterials } from "./tree-materials";

/** A fresh seedling is this part of a full-grown tree: about 0.9 m. */
const SEEDLING_AGE = 0.07;
/** Growth starts slowly: about 3 m after one day and 7 m after two days. */
const GROWTH_CURVE = 1.5;
/** Each step has its own shape. Between two steps a tree only gets larger. */
const AGE_STEPS = [SEEDLING_AGE, 0.105, 0.16, 0.24, 0.36, 0.52, 0.74, 1];
const YOUNG_AGE = 0.3;
const NEAR_DISTANCE = 49;
const SEED = 310;
const FIRST_CAPACITY = 32;
const dummy = new THREE.Object3D();

/** The size of a planted tree as a part of the full size. */
export const ageOf = (plant: Plant, elapsed: number) =>
  THREE.MathUtils.lerp(
    SEEDLING_AGE,
    1,
    growthOf(plant, elapsed) ** GROWTH_CURVE,
  );

class GrowthStep {
  private trunk: THREE.InstancedMesh;
  private leaves: THREE.InstancedMesh;
  private capacity = FIRST_CAPACITY;
  private count = 0;
  constructor(
    private readonly scene: THREE.Scene,
    private readonly age: number,
    look: { model: TreeModel; detail: TreeDetail; materials: TreeMaterials },
  ) {
    const { trunk, foliage } = look.model.geometry(look.detail, age);
    const { bark, leaves } = look.materials[PLANTED_TREE.kind];
    this.trunk = this.instances(trunk, bark);
    this.leaves = this.instances(foliage, leaves);
    this.trunk.castShadow = this.leaves.castShadow = look.detail !== "far";
  }
  private instances(geometry: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.InstancedMesh(geometry, material, this.capacity);
    mesh.receiveShadow = true;
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }
  /** Replaces the full buffers by larger ones. */
  private enlarge() {
    this.capacity *= 2;
    const larger = (old: THREE.InstancedMesh) => {
      const mesh = this.instances(old.geometry, old.material as THREE.Material);
      mesh.castShadow = old.castShadow;
      mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      if (old.instanceColor) {
        mesh.setColorAt(0, new THREE.Color());
        mesh.instanceColor!.array.set(old.instanceColor.array);
      }
      this.scene.remove(old);
      old.dispose();
      return mesh;
    };
    this.trunk = larger(this.trunk);
    this.leaves = larger(this.leaves);
  }
  clear() {
    this.count = 0;
  }
  add(place: THREE.Object3D, age: number, color: THREE.Color) {
    if (this.count === this.capacity) this.enlarge();
    place.scale.setScalar(age / this.age);
    place.updateMatrix();
    this.trunk.setMatrixAt(this.count, place.matrix);
    this.leaves.setMatrixAt(this.count, place.matrix);
    this.leaves.setColorAt(this.count, color);
    this.count++;
  }
  show() {
    for (const mesh of [this.trunk, this.leaves]) {
      mesh.visible = this.count > 0;
      if (!this.count) continue;
      mesh.count = this.count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
}

/** Every planted tree, from the seedling to the full-grown tree. */
export class PlantedTrees {
  private readonly steps: GrowthStep[];
  private readonly distant: GrowthStep;
  constructor(
    scene: THREE.Scene,
    private readonly sim: Simulation,
    materials: TreeMaterials,
  ) {
    const model = new TreeModel(PLANTED_TREE.kind, SEED);
    const step = (age: number, detail: TreeDetail) =>
      new GrowthStep(scene, age, { model, detail, materials });
    this.steps = AGE_STEPS.map((age) =>
      step(age, age < YOUNG_AGE ? "young" : "near"),
    );
    this.distant = step(1, "far");
  }
  sync(viewDistance: number) {
    const { state } = this.sim;
    if (!state.plants.length) return;
    const all = [...this.steps, this.distant];
    for (const step of all) step.clear();
    for (const plant of state.plants) {
      const gap = distance(plant.position, state.player.position);
      if (gap < viewDistance && this.sim.plantAlive(plant))
        this.place(plant, gap);
    }
    for (const step of all) step.show();
  }
  private place(plant: Plant, gap: number) {
    const { elapsed, seed } = this.sim.state;
    const { x, z } = plant.position;
    const random = rng(seed + Number(plant.id.slice(1)));
    dummy.position.set(x, heightAt(x, z, seed), z);
    dummy.rotation.set(0, random() * Math.PI * 2, 0);
    const age = ageOf(plant, elapsed);
    this.stepFor(age, gap).add(dummy, age, leafColor(random));
  }
  private stepFor(age: number, gap: number) {
    if (age === 1 && gap > NEAR_DISTANCE) return this.distant;
    return this.steps[AGE_STEPS.filter((step) => step <= age).length - 1]!;
  }
}
