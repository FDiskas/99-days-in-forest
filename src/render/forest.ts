import * as THREE from "three";
import { distance, heightAt, rng } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import type { Tree, TreeKind } from "../domain/types";
import { leafColor } from "./leaf-color";
import { PlantedTrees } from "./planted-trees";
import { TreeModel, type TreeGeometry } from "./tree-geometry";
import {
  treeMaterials,
  windForce,
  windTime,
  type TreeMaterials,
} from "./tree-materials";

const TILE_SIZE = 32;
const NEAR_DISTANCE = 49;
const SHADOW_DISTANCE = 55;
const VIEW_DISTANCE = { day: 220, night: 108 } as const;
/** Seeds of the individuals of each species. One tile shows one of them. */
const INDIVIDUALS: Record<TreeKind, number[]> = {
  pine: [310, 1204, 13977],
  spruce: [412, 2077, 11744],
  birch: [510, 18020, 36330],
};
/** How much faster and further the crowns move at the height of a storm. */
const STORM_HASTE = 2.2;
const STORM_FORCE = 2.6;
const dummy = new THREE.Object3D();
type Pair = { trunk: THREE.InstancedMesh; leaf: THREE.InstancedMesh };
type Batch = {
  near: Pair;
  far: Pair;
  trees: Tree[];
  hidden: Set<string>;
  center: { x: number; z: number };
};
function byTile(trees: Tree[]) {
  const tiles = new Map<string, Tree[]>();
  for (const tree of trees) {
    const { x, z } = tree.position;
    const key = Math.floor(x / TILE_SIZE) + ":" + Math.floor(z / TILE_SIZE);
    const tile = tiles.get(key) ?? [];
    tile.push(tree);
    tiles.set(key, tile);
  }
  return [...tiles.values()];
}
export class ForestView {
  private readonly batches: Batch[] = [];
  private readonly materials: TreeMaterials;
  private readonly planted: PlantedTrees;
  constructor(
    private readonly scene: THREE.Scene,
    private readonly sim: Simulation,
  ) {
    const { seed, plants } = sim.state;
    this.materials = treeMaterials(seed);
    this.planted = new PlantedTrees(scene, sim, this.materials);
    const plantIds = new Set(plants.map((plant) => plant.id));
    const wild = sim.world.trees.filter((tree) => !plantIds.has(tree.id));
    const random = rng(seed + 5);
    for (const kind of ["pine", "spruce", "birch"] as const) {
      const shapes = INDIVIDUALS[kind].map((individual) => {
        const model = new TreeModel(kind, individual);
        return { near: model.geometry("near"), far: model.geometry("far") };
      });
      const tiles = byTile(wild.filter((tree) => tree.kind === kind));
      tiles.forEach((trees, i) => {
        const { near, far } = shapes[i % shapes.length]!;
        const pairs = {
          near: this.pair(near, kind, trees.length),
          far: this.pair(far, kind, trees.length),
        };
        this.batches.push(this.fill(pairs, trees, random));
      });
    }
  }
  private pair(shape: TreeGeometry, kind: TreeKind, count: number): Pair {
    const { bark, leaves } = this.materials[kind];
    const trunk = new THREE.InstancedMesh(shape.trunk, bark, count);
    const leaf = new THREE.InstancedMesh(shape.foliage, leaves, count);
    trunk.receiveShadow = leaf.receiveShadow = true;
    this.scene.add(trunk, leaf);
    return { trunk, leaf };
  }
  private fill(
    { near, far }: Pick<Batch, "near" | "far">,
    trees: Tree[],
    random: () => number,
  ): Batch {
    const { sim } = this;
    trees.forEach((tree, i) => {
      const { x, z } = tree.position;
      dummy.position.set(x, heightAt(x, z, sim.state.seed), z);
      dummy.scale.setScalar(sim.treeAlive(tree) ? tree.scale : 0);
      dummy.rotation.set(0, random() * Math.PI * 2, 0);
      dummy.updateMatrix();
      const color = leafColor(random);
      for (const { trunk, leaf } of [near, far]) {
        trunk.setMatrixAt(i, dummy.matrix);
        leaf.setMatrixAt(i, dummy.matrix);
        leaf.setColorAt(i, color);
      }
    });
    for (const { trunk, leaf } of [near, far]) {
      trunk.computeBoundingSphere();
      leaf.computeBoundingSphere();
    }
    return {
      near,
      far,
      trees,
      center: {
        x: trees.reduce((sum, t) => sum + t.position.x, 0) / trees.length,
        z: trees.reduce((sum, t) => sum + t.position.z, 0) / trees.length,
      },
      hidden: new Set(trees.filter((t) => !sim.treeAlive(t)).map((t) => t.id)),
    };
  }
  /** Moves the leaves. Runs in every frame, unlike sync. */
  blow(dt: number, storm: number) {
    windTime.value += dt * (1 + STORM_HASTE * storm);
    windForce.value = 1 + STORM_FORCE * storm;
  }
  sync() {
    const { night, state } = this.sim;
    const viewDistance = VIEW_DISTANCE[night ? "night" : "day"];
    for (const batch of this.batches) {
      const gap = distance(batch.center, state.player.position);
      const isVisible = gap < viewDistance,
        isNear = gap < NEAR_DISTANCE;
      const { near, far } = batch;
      near.trunk.visible = near.leaf.visible = isVisible && isNear;
      far.trunk.visible = far.leaf.visible = isVisible && !isNear;
      near.trunk.castShadow = near.leaf.castShadow = gap < SHADOW_DISTANCE;
      if (isVisible) this.hideFelled(batch);
    }
    this.planted.sync(viewDistance);
  }
  private hideFelled({ near, far, trees, hidden }: Batch) {
    trees.forEach((tree, i) => {
      if (this.sim.treeAlive(tree) || hidden.has(tree.id)) return;
      dummy.scale.setScalar(0);
      dummy.updateMatrix();
      for (const mesh of [near.trunk, near.leaf, far.trunk, far.leaf]) {
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.instanceMatrix.needsUpdate = true;
      }
      hidden.add(tree.id);
    });
  }
}
