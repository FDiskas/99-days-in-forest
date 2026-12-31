import * as THREE from "three";
import { heightAt, rng } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import type { Tree, TreeKind } from "../domain/types";
import { DRAW_ORDER } from "./layers";
import { leafColor } from "./leaf-color";
import { PlantedTrees } from "./planted-trees";
import { Scatter, type Spot } from "./scatter";
import { TreeModel, type TreeGeometry } from "./tree-geometry";
import { INDIVIDUALS } from "./tree-species";
import {
  treeMaterials,
  windForce,
  windTime,
  type TreeMaterials,
} from "./tree-materials";

const TILE_SIZE = 32;
const NEAR_DISTANCE = 49;
const VIEW_DISTANCE = { day: 220, night: 108 } as const;
/** How much faster and further the crowns move at the height of a storm. */
const STORM_HASTE = 2.2;
const STORM_FORCE = 2.6;
/** Metres that a storm can push a branch out of the resting crown. */
const LARGEST_SWAY = 0.7;
const dummy = new THREE.Object3D();
type TreeSpot = Spot & { tree: Tree };
/** All wild trees that share one individual shape. */
type Grove = {
  near: TreeGeometry;
  far: TreeGeometry;
  crown: THREE.Sphere;
  spots: TreeSpot[];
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
/** The space that a tree of scale 1 fills in any wind. */
function crownBounds({ trunk, foliage }: TreeGeometry) {
  trunk.computeBoundingSphere();
  foliage.computeBoundingSphere();
  const bounds = trunk.boundingSphere!.clone().union(foliage.boundingSphere!);
  bounds.radius += LARGEST_SWAY;
  return bounds;
}
export class ForestView {
  private readonly stands: Scatter<TreeSpot>[] = [];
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
    // One tile shows one individual of each species.
    for (const kind of ["pine", "spruce", "birch"] as const) {
      const groves = INDIVIDUALS[kind].map((individual) =>
        this.grove(new TreeModel(kind, individual)),
      );
      const tiles = byTile(wild.filter((tree) => tree.kind === kind));
      tiles.forEach((trees, i) => {
        const { spots, crown } = groves[i % groves.length]!;
        for (const tree of trees) spots.push(this.spot(tree, crown, random));
      });
      for (const grove of groves) this.stands.push(this.stand(grove, kind));
    }
  }
  private grove(model: TreeModel): Grove {
    const near = model.geometry("near");
    return {
      near,
      far: model.geometry("far"),
      crown: crownBounds(near),
      spots: [],
    };
  }
  private stand({ near, far, spots }: Grove, kind: TreeKind) {
    const { bark, leaves } = this.materials[kind];
    const partsOf = ({ trunk, foliage }: TreeGeometry) => [
      { geometry: trunk, material: bark },
      { geometry: foliage, material: leaves, isTinted: true },
    ];
    return new Scatter(this.scene, spots, {
      parts: partsOf(near),
      renderOrder: DRAW_ORDER.nearTrees,
      distant: {
        parts: partsOf(far),
        from: NEAR_DISTANCE,
        renderOrder: DRAW_ORDER.farTrees,
      },
    });
  }
  private spot(
    tree: Tree,
    crown: THREE.Sphere,
    random: () => number,
  ): TreeSpot {
    const { x, z } = tree.position;
    dummy.position.set(x, heightAt(x, z, this.sim.state.seed), z);
    dummy.scale.setScalar(tree.scale);
    dummy.rotation.set(0, random() * Math.PI * 2, 0);
    dummy.updateMatrix();
    const matrix = dummy.matrix.clone();
    return {
      tree,
      matrix,
      bounds: crown.clone().applyMatrix4(matrix),
      color: leafColor(random),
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
    for (const stand of this.stands) {
      stand.removeWhere(({ tree }) => !this.sim.treeAlive(tree));
      stand.sync(state.player.position, viewDistance);
    }
    this.planted.sync(viewDistance);
  }
  /** Picks the trees that the camera sees. Runs in every frame. */
  draw(frustum: THREE.Frustum) {
    for (const stand of this.stands) stand.draw(frustum);
  }
  drawShadows(frustum: THREE.Frustum) {
    for (const stand of this.stands) stand.drawShadows(frustum);
  }
}
