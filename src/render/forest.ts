import * as THREE from "three";
import { distance, heightAt, rng } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import type { Tree, TreeKind } from "../domain/types";
import { birchBarkMaps } from "./birch-bark";
import { pbr, foliageMaterial, broadleafMaterial } from "./assets";
import { geometryFor } from "./tree-geometry";
import { forestMaterial } from "./materials";

const dummy = new THREE.Object3D();
type Pair = { trunk: THREE.InstancedMesh; leaf: THREE.InstancedMesh };
type Batch = {
  near: Pair;
  far: Pair;
  trees: Tree[];
  hidden: Set<string>;
  center: { x: number; z: number };
};
export class ForestView {
  private batches: Batch[] = [];
  private added = new Map<string, THREE.Group>();
  private bark: Record<TreeKind, THREE.Material>;
  private leaves: Record<TreeKind, THREE.Material>;
  constructor(
    private scene: THREE.Scene,
    private sim: Simulation,
  ) {
    const seed = sim.state.seed;
    const barkMaterial = () =>
      forestMaterial({
        ...pbr("bark"),
        roughness: 1,
        normalScale: new THREE.Vector2(0.8, 0.8),
      });
    this.bark = {
      pine: barkMaterial(),
      spruce: barkMaterial(),
      birch: forestMaterial({
        ...birchBarkMaps(seed + 4),
        roughness: 0.92,
      }),
    };
    this.leaves = {
      pine: foliageMaterial("pine"),
      spruce: foliageMaterial("fir"),
      birch: broadleafMaterial(),
    };
    const random = rng(seed + 5);
    for (const kind of ["pine", "spruce", "birch"] as const) {
      const tiles = new Map<string, Tree[]>();
      for (const tree of sim.world.trees.filter((t) => t.kind === kind)) {
        const key =
          Math.floor(tree.position.x / 32) +
          ":" +
          Math.floor(tree.position.z / 32);
        const tile = tiles.get(key) ?? [];
        tile.push(tree);
        tiles.set(key, tile);
      }
      const high = geometryFor(kind, true),
        low = geometryFor(kind, false);
      for (const trees of tiles.values()) {
        const pair = (g: ReturnType<typeof geometryFor>): Pair => {
          const trunk = new THREE.InstancedMesh(
            g.trunk,
            this.bark[kind],
            trees.length,
          );
          const leaf = new THREE.InstancedMesh(
            g.foliage,
            this.leaves[kind],
            trees.length,
          );
          trunk.receiveShadow = leaf.receiveShadow = true;
          scene.add(trunk, leaf);
          return { trunk, leaf };
        };
        const near = pair(high),
          far = pair(low);
        trees.forEach((tree, i) => {
          const p = tree.position;
          dummy.position.set(p.x, heightAt(p.x, p.z, seed), p.z);
          dummy.scale.setScalar(sim.treeAlive(tree) ? tree.scale : 0);
          dummy.rotation.set(0, random() * Math.PI * 2, 0);
          dummy.updateMatrix();
          const color = new THREE.Color().setHSL(
            0.16 + random() * 0.07,
            0.1,
            0.76 + random() * 0.22,
          );
          for (const batch of [near, far]) {
            batch.trunk.setMatrixAt(i, dummy.matrix);
            batch.leaf.setMatrixAt(i, dummy.matrix);
            batch.leaf.setColorAt(i, color);
          }
        });
        for (const p of [near, far]) {
          p.trunk.computeBoundingSphere();
          p.leaf.computeBoundingSphere();
        }
        this.batches.push({
          near,
          far,
          trees,
          center: {
            x: trees.reduce((v, t) => v + t.position.x, 0) / trees.length,
            z: trees.reduce((v, t) => v + t.position.z, 0) / trees.length,
          },
          hidden: new Set(
            trees.filter((t) => !sim.treeAlive(t)).map((t) => t.id),
          ),
        });
      }
    }
  }
  sync() {
    const player = this.sim.state.player.position;
    for (const batch of this.batches) {
      const d = distance(batch.center, player),
        visible = d < (this.sim.night ? 108 : 220),
        high = d < 49;
      batch.near.trunk.visible = batch.near.leaf.visible = visible && high;
      batch.far.trunk.visible = batch.far.leaf.visible = visible && !high;
      batch.near.trunk.castShadow = batch.near.leaf.castShadow = d < 55;
      batch.far.trunk.castShadow = batch.far.leaf.castShadow = false;
      if (!visible) continue;
      batch.trees.forEach((tree, i) => {
        if (this.sim.treeAlive(tree) || batch.hidden.has(tree.id)) return;
        dummy.position.set(
          tree.position.x,
          heightAt(tree.position.x, tree.position.z, this.sim.state.seed),
          tree.position.z,
        );
        dummy.scale.setScalar(0);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        for (const pair of [batch.near, batch.far]) {
          pair.trunk.setMatrixAt(i, dummy.matrix);
          pair.leaf.setMatrixAt(i, dummy.matrix);
          pair.trunk.instanceMatrix.needsUpdate =
            pair.leaf.instanceMatrix.needsUpdate = true;
        }
        batch.hidden.add(tree.id);
      });
    }
    for (const tree of this.sim.world.trees.filter((t) =>
      t.id.startsWith("P"),
    )) {
      if (
        !this.added.has(tree.id) &&
        !this.batches.some((b) => b.trees.some((t) => t.id === tree.id))
      ) {
        const g = geometryFor(tree.kind),
          group = new THREE.Group();
        group.add(
          new THREE.Mesh(g.trunk, this.bark[tree.kind]),
          new THREE.Mesh(g.foliage, this.leaves[tree.kind]),
        );
        group.position.set(
          tree.position.x,
          heightAt(tree.position.x, tree.position.z, this.sim.state.seed),
          tree.position.z,
        );
        group.scale.setScalar(tree.scale);
        this.scene.add(group);
        this.added.set(tree.id, group);
      }
      const group = this.added.get(tree.id);
      if (group) group.visible = this.sim.treeAlive(tree);
    }
  }
}
