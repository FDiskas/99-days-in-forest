import * as THREE from "three";
import { heightAt, rng } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import type { Tree, TreeKind } from "../domain/types";
import { DRAW_ORDER } from "./layers";
import { leafColor } from "./leaf-color";
import { PlantedTrees } from "./planted-trees";
import type { Fineness } from "./detail";
import { FallingTrees, type TreeBody } from "./falling-trees";
import { NOWHERE, Scatter, type Range, type Spot } from "./scatter";
import { TreeModel, type TreeDetail, type TreeGeometry } from "./tree-geometry";
import { INDIVIDUALS } from "./tree-species";
import {
  treeMaterials,
  windForce,
  windTime,
  type TreeMaterials,
} from "./tree-materials";

const TILE_SIZE = 32;
/** Where each shape of a tree is drawn, in metres from the player. */
const RANGES: Record<Fineness, Record<TreeDetail, Range>> = {
  fine: {
    near: [0, 49],
    young: NOWHERE,
    far: [49, Infinity],
    sparse: NOWHERE,
  },
  coarse: {
    near: NOWHERE,
    young: [0, 15],
    far: [15, 45],
    sparse: [45, Infinity],
  },
};
const SHAPES = Object.keys(RANGES.fine) as TreeDetail[];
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
  shapes: Record<TreeDetail, TreeGeometry>;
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
  private readonly falling: FallingTrees;
  /** The shape and place of every wild tree. */
  private readonly bodies = new Map<string, TreeBody>();
  constructor(
    private readonly scene: THREE.Scene,
    private readonly sim: Simulation,
  ) {
    const { seed, plants } = sim.state;
    this.materials = treeMaterials(seed);
    this.planted = new PlantedTrees(scene, sim, this.materials);
    this.falling = new FallingTrees(scene, seed, this.materials);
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
        const { spots, crown, shapes } = groves[i % groves.length]!;
        for (const tree of trees) {
          const spot = this.spot(tree, crown, random);
          spots.push(spot);
          this.bodies.set(tree.id, { ...spot, shape: shapes.near });
        }
      });
      for (const grove of groves) this.stands.push(this.stand(grove, kind));
    }
  }
  private grove(model: TreeModel): Grove {
    const shapes = {
      near: model.geometry("near"),
      young: model.geometry("young"),
      far: model.geometry("far"),
      sparse: model.geometry("sparse"),
    };
    return { shapes, crown: crownBounds(shapes.near), spots: [] };
  }
  private stand({ shapes, spots }: Grove, kind: TreeKind) {
    const { bark, leaves } = this.materials[kind];
    const partsOf = ({ trunk, foliage }: TreeGeometry) => [
      { geometry: trunk, material: bark },
      { geometry: foliage, material: leaves, isTinted: true },
    ];
    return new Scatter(this.scene, spots, {
      levels: SHAPES.map((name) => ({
        parts: partsOf(shapes[name]),
        renderOrder:
          DRAW_ORDER[
            name === "near" || name === "young" ? "nearTrees" : "farTrees"
          ],
        range: RANGES.fine[name],
      })),
      sunCasters: partsOf(shapes.near),
      flameCasters: partsOf({
        trunk: shapes.young.trunk,
        foliage: shapes.far.foliage,
      }),
    });
  }
  setDetail(fineness: Fineness) {
    const ranges = SHAPES.map((name) => RANGES[fineness][name]);
    for (const stand of this.stands) stand.setRanges(ranges);
    this.planted.setDetail(fineness);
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
  /** Lets a tree fall that has just got its last blow. */
  fell(treeId: string, heading: number) {
    const plant = this.sim.state.plants.find(({ id }) => id === treeId);
    const tree = this.sim.world.trees.find(({ id }) => id === treeId);
    const body =
      plant && tree
        ? { tree, ...this.planted.bodyOf(plant) }
        : this.bodies.get(treeId);
    if (body) this.falling.fell(body, heading);
  }
  /** Moves the falling trees. Returns those that hit the ground now. */
  fall(dt: number) {
    return this.falling.update(dt);
  }
  /** Moves the leaves. Runs in every frame, unlike sync. */
  blow(dt: number, storm: number) {
    windTime.value += dt * (1 + STORM_HASTE * storm);
    windForce.value = 1 + STORM_FORCE * storm;
  }
  /** @param reach Metres that the camera can see. */
  sync(reach: number) {
    const { night, state } = this.sim;
    const viewDistance = Math.max(
      reach,
      VIEW_DISTANCE[night ? "night" : "day"],
    );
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
  drawSunShadows(frustum: THREE.Frustum) {
    for (const stand of this.stands) stand.drawSunShadows(frustum);
  }
  drawFlameShadows(pools: THREE.Sphere[]) {
    for (const stand of this.stands) stand.drawFlameShadows(pools);
  }
}
