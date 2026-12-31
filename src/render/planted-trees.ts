import * as THREE from "three";
import { distance, heightAt } from "../domain/math";
import { chanceOf, growthOf, treeFrom } from "../domain/rules";
import type { Simulation } from "../domain/simulation";
import type { Plant, TreeKind } from "../domain/types";
import type { Fineness } from "./detail";
import type { TreeBody } from "./falling-trees";
import { leafColor } from "./leaf-color";
import { TreeModel, type TreeDetail } from "./tree-geometry";
import type { TreeMaterials } from "./tree-materials";
import { INDIVIDUALS } from "./tree-species";

/** A fresh seedling is this part of a full-grown tree: about 0.9 m. */
const SEEDLING_AGE = 0.07;
/** Growth starts slowly: about 3 m after one day and 7 m after two days. */
const GROWTH_CURVE = 1.5;
/** Each step has its own shape. Between two steps a tree only gets larger. */
const AGE_STEPS = [SEEDLING_AGE, 0.105, 0.16, 0.24, 0.36, 0.52, 0.74, 1];
const YOUNG_AGE = 0.3;
/** Grown trees that are further away get the simple shape. */
const NEAR_DISTANCE: Record<Fineness, number> = { fine: 49, coarse: 15 };
const FIRST_CAPACITY = 32;
/** Radians by which a trunk may lean to each side. */
const LARGEST_LEAN = 0.05;
/** The crown of a plant is wider or narrower by up to this share. */
const WIDTH_SPREAD = 0.14;
const pick = <T>(items: readonly T[], random: () => number) =>
  items[Math.floor(random() * items.length)]!;
/** From -1 to 1. */
const deviation = (random: () => number) => random() * 2 - 1;
const dummy = new THREE.Object3D();

/** The size of a planted tree as a part of the full size. */
export const ageOf = (plant: Plant, elapsed: number) =>
  THREE.MathUtils.lerp(
    SEEDLING_AGE,
    1,
    growthOf(plant, elapsed) ** GROWTH_CURVE,
  );

/** What makes a plant different from every other one. It never changes. */
type Individual = {
  model: string;
  scale: number;
  width: number;
  rotation: THREE.Euler;
  color: THREE.Color;
};
const modelName = (kind: TreeKind, individual: number) =>
  `${kind}:${individual}`;
function individualOf(plant: Plant, seed: number): Individual {
  const { kind, scale } = treeFrom(plant, seed);
  const random = chanceOf(plant, seed + 1);
  return {
    model: modelName(kind, pick(INDIVIDUALS[kind], random)),
    scale,
    width: 1 + deviation(random) * WIDTH_SPREAD,
    rotation: new THREE.Euler(
      deviation(random) * LARGEST_LEAN,
      random() * Math.PI * 2,
      deviation(random) * LARGEST_LEAN,
    ),
    color: leafColor(random),
  };
}

type StepLook = {
  model: TreeModel;
  detail: TreeDetail;
  materials: TreeMaterials[TreeKind];
};
/** All plants of one shape that have reached one size. */
class GrowthStep {
  private trunk: THREE.InstancedMesh;
  private leaves: THREE.InstancedMesh;
  private capacity = FIRST_CAPACITY;
  private count = 0;
  constructor(
    private readonly scene: THREE.Scene,
    private readonly age: number,
    { model, detail, materials: { bark, leaves } }: StepLook,
  ) {
    const { trunk, foliage } = model.geometry(detail, age);
    this.trunk = this.instances(trunk, bark);
    this.leaves = this.instances(foliage, leaves);
    this.trunk.castShadow = this.leaves.castShadow = detail !== "far";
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
  add(place: THREE.Object3D, age: number, look: Individual) {
    if (this.count === this.capacity) this.enlarge();
    const height = (age / this.age) * look.scale;
    const width = height * look.width;
    place.scale.set(width, height, width);
    place.updateMatrix();
    this.trunk.setMatrixAt(this.count, place.matrix);
    this.leaves.setMatrixAt(this.count, place.matrix);
    this.leaves.setColorAt(this.count, look.color);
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

/** One shape at every size. A size is built when the first plant reaches it. */
class GrowingShape {
  private readonly steps = new Map<string, GrowthStep>();
  constructor(
    private readonly scene: THREE.Scene,
    private readonly look: Omit<StepLook, "detail">,
  ) {}
  stepFor(age: number, gap: number, fineness: Fineness) {
    if (age === 1 && gap > NEAR_DISTANCE[fineness]) return this.step(1, "far");
    const size = AGE_STEPS.filter((step) => step <= age).at(-1)!;
    const isSimple = size < YOUNG_AGE || fineness === "coarse";
    return this.step(size, isSimple ? "young" : "near");
  }
  private step(age: number, detail: TreeDetail) {
    const key = detail + age;
    const known = this.steps.get(key);
    if (known) return known;
    const step = new GrowthStep(this.scene, age, { ...this.look, detail });
    this.steps.set(key, step);
    return step;
  }
  grownShape() {
    return this.look.model.geometry("near");
  }
  clear() {
    for (const step of this.steps.values()) step.clear();
  }
  show() {
    for (const step of this.steps.values()) step.show();
  }
}

/** Every planted tree, from the seedling to the full-grown tree. */
export class PlantedTrees {
  private readonly shapes = new Map<string, GrowingShape>();
  private readonly individuals = new Map<string, Individual>();
  private fineness: Fineness = "fine";
  constructor(
    scene: THREE.Scene,
    private readonly sim: Simulation,
    materials: TreeMaterials,
  ) {
    for (const kind of Object.keys(INDIVIDUALS) as TreeKind[])
      for (const seed of INDIVIDUALS[kind]) {
        const model = new TreeModel(kind, seed);
        const look = { model, materials: materials[kind] };
        this.shapes.set(modelName(kind, seed), new GrowingShape(scene, look));
      }
  }
  setDetail(fineness: Fineness) {
    this.fineness = fineness;
  }
  sync(viewDistance: number) {
    const { state } = this.sim;
    if (!state.plants.length) return;
    const shapes = [...this.shapes.values()];
    for (const shape of shapes) shape.clear();
    for (const plant of state.plants) {
      const gap = distance(plant.position, state.player.position);
      if (gap < viewDistance && this.sim.plantAlive(plant))
        this.place(plant, gap);
    }
    for (const shape of shapes) shape.show();
  }
  private place(plant: Plant, gap: number) {
    const { elapsed, seed } = this.sim.state;
    const { x, z } = plant.position;
    const look = this.lookOf(plant);
    dummy.position.set(x, heightAt(x, z, seed), z);
    dummy.rotation.copy(look.rotation);
    const age = ageOf(plant, elapsed);
    this.shapes
      .get(look.model)!
      .stepFor(age, gap, this.fineness)
      .add(dummy, age, look);
  }
  /** The full-grown body of a plant, for its fall. */
  bodyOf(plant: Plant): Omit<TreeBody, "tree"> {
    const look = this.lookOf(plant);
    dummy.position.set(0, 0, 0);
    dummy.rotation.copy(look.rotation);
    const width = look.scale * look.width;
    dummy.scale.set(width, look.scale, width);
    dummy.updateMatrix();
    return {
      shape: this.shapes.get(look.model)!.grownShape(),
      matrix: dummy.matrix.clone(),
      color: look.color,
    };
  }
  private lookOf(plant: Plant) {
    const known = this.individuals.get(plant.id);
    if (known) return known;
    const look = individualOf(plant, this.sim.state.seed);
    this.individuals.set(plant.id, look);
    return look;
  }
}
