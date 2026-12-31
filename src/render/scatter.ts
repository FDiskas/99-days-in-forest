import * as THREE from "three";
import type { Vec2 } from "../domain/types";
import { FLAME_SHADOW_LAYER, SUN_SHADOW_LAYER } from "./layers";
/** The shadow box reaches this far on the ground, together with the height of a tree. */
const SHADOW_REACH = 75;
/** One place where the shape stands. */
export type Spot = {
  matrix: THREE.Matrix4;
  bounds: THREE.Sphere;
  color?: THREE.Color;
};
type Part = {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  isTinted?: boolean;
};
/** Metres from the viewer: the shape is drawn from the first up to the second. */
export type Range = readonly [number, number];
export const EVERYWHERE: Range = [0, Infinity];
export const NOWHERE: Range = [Infinity, Infinity];
type Level = { parts: Part[]; renderOrder: number; range: Range };
type ScatterLook = {
  /** Simpler shapes serve places that are further away. */
  levels: Level[];
  /** The shapes that throw shadows. */
  sunCasters: Part[];
  flameCasters: Part[];
};
/** One draw call for each part. It holds only the places that a camera can see. */
class Copies {
  private readonly meshes: THREE.InstancedMesh[];
  private readonly matrices: THREE.InstancedBufferAttribute;
  private readonly colors: THREE.InstancedBufferAttribute;
  constructor(parts: Part[], capacity: number) {
    this.matrices = new THREE.InstancedBufferAttribute(
      new Float32Array(capacity * 16),
      16,
    );
    this.colors = new THREE.InstancedBufferAttribute(
      new Float32Array(capacity * 3).fill(1),
      3,
    );
    this.meshes = parts.map(({ geometry, material, isTinted }) => {
      const mesh = new THREE.InstancedMesh(geometry, material, 0);
      mesh.instanceMatrix = this.matrices;
      if (isTinted) mesh.instanceColor = this.colors;
      mesh.frustumCulled = false;
      // One copy without a size lets the shaders compile before the first picture.
      mesh.count = 1;
      return mesh;
    });
  }
  addTo(scene: THREE.Scene, prepare: (mesh: THREE.InstancedMesh) => void) {
    this.meshes.forEach(prepare);
    scene.add(...this.meshes);
    return this;
  }
  show(spots: Spot[], isSeen: (bounds: THREE.Sphere) => boolean) {
    let count = 0;
    for (const { matrix, bounds, color } of spots) {
      if (!isSeen(bounds)) continue;
      matrix.toArray(this.matrices.array, count * 16);
      color?.toArray(this.colors.array, count * 3);
      count++;
    }
    for (const mesh of this.meshes) {
      mesh.count = count;
      mesh.visible = count > 0;
    }
    if (!count) return;
    for (const attribute of [this.matrices, this.colors]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
}
/**
 * One shape at many fixed places of the world. The places are sorted from near to
 * far, so that the graphics card skips everything that stands behind something else.
 */
export class Scatter<Place extends Spot = Spot> {
  private readonly levels: { copies: Copies; range: Range; spots: Place[] }[];
  private readonly sunCasters: Copies;
  private readonly flameCasters: Copies;
  private sunSpots: Place[] = [];
  constructor(
    scene: THREE.Scene,
    private spots: Place[],
    { levels, sunCasters, flameCasters }: ScatterLook,
  ) {
    const copies = (shape: Part[]) => new Copies(shape, spots.length);
    this.levels = levels.map(({ parts, renderOrder, range }) => ({
      copies: copies(parts).addTo(scene, (mesh) => {
        mesh.receiveShadow = true;
        mesh.renderOrder = renderOrder;
      }),
      range,
      spots: [],
    }));
    const castOn = (layer: number) => (mesh: THREE.InstancedMesh) => {
      mesh.castShadow = true;
      mesh.layers.set(layer);
    };
    this.sunCasters = copies(sunCasters).addTo(scene, castOn(SUN_SHADOW_LAYER));
    this.flameCasters = copies(flameCasters).addTo(
      scene,
      castOn(FLAME_SHADOW_LAYER),
    );
  }
  /** Sets where each shape is drawn, in the order of the levels. */
  setRanges(ranges: Range[]) {
    this.levels.forEach((level, i) => (level.range = ranges[i] ?? NOWHERE));
  }
  removeWhere(isGone: (spot: Place) => boolean) {
    this.spots = this.spots.filter((spot) => !isGone(spot));
  }
  /** Finds the places around the viewer. A few times per second are enough. */
  sync(viewer: Vec2, reach: number) {
    const around = this.spots
      .map((spot) => {
        const { x, z } = spot.bounds.center;
        return { spot, gap: Math.hypot(x - viewer.x, z - viewer.z) };
      })
      .filter(({ spot, gap }) => gap - spot.bounds.radius < reach)
      .sort((a, b) => a.gap - b.gap);
    const within = ([from, to]: Range) =>
      around
        .filter(({ gap }) => gap >= from && gap < to)
        .map(({ spot }) => spot);
    for (const level of this.levels) level.spots = within(level.range);
    this.sunSpots = within([0, SHADOW_REACH]);
  }
  draw(frustum: THREE.Frustum) {
    for (const { copies, spots } of this.levels)
      copies.show(spots, (bounds) => frustum.intersectsSphere(bounds));
  }
  drawSunShadows(frustum: THREE.Frustum) {
    this.sunCasters.show(this.sunSpots, (bounds) =>
      frustum.intersectsSphere(bounds),
    );
  }
  /** Chooses what stands in the light of a flame. Flames stay in place, so this is rare. */
  drawFlameShadows(pools: THREE.Sphere[]) {
    this.flameCasters.show(this.spots, (bounds) =>
      pools.some((pool) => pool.intersectsSphere(bounds)),
    );
  }
}
