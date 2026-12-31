import * as THREE from "three";
import type { Vec2 } from "../domain/types";
import { SHADOW_ONLY_LAYER } from "./layers";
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
type Distant = { parts: Part[]; from: number; renderOrder: number };
type ScatterLook = {
  parts: Part[];
  renderOrder: number;
  /** A simpler shape for places that are further away. */
  distant?: Distant;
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
  show(spots: Spot[], frustum: THREE.Frustum) {
    let count = 0;
    for (const { matrix, bounds, color } of spots) {
      if (!frustum.intersectsSphere(bounds)) continue;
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
  private readonly near: Copies;
  private readonly far: Copies | null;
  private readonly casters: Copies;
  private nearSpots: Place[] = [];
  private farSpots: Place[] = [];
  private castingSpots: Place[] = [];
  private readonly farFrom: number;
  constructor(
    scene: THREE.Scene,
    private spots: Place[],
    { parts, renderOrder, distant }: ScatterLook,
  ) {
    const copies = (shape: Part[]) => new Copies(shape, spots.length);
    const drawAt = (order: number) => (mesh: THREE.InstancedMesh) => {
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
    };
    this.near = copies(parts).addTo(scene, drawAt(renderOrder));
    this.far = distant
      ? copies(distant.parts).addTo(scene, drawAt(distant.renderOrder))
      : null;
    this.casters = copies(parts).addTo(scene, (mesh) => {
      mesh.castShadow = true;
      mesh.layers.set(SHADOW_ONLY_LAYER);
    });
    this.farFrom = distant?.from ?? Infinity;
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
    const within = (from: number, to: number) =>
      around
        .filter(({ gap }) => gap >= from && gap < to)
        .map(({ spot }) => spot);
    this.nearSpots = within(0, this.farFrom);
    this.farSpots = within(this.farFrom, Infinity);
    this.castingSpots = within(0, SHADOW_REACH);
  }
  draw(frustum: THREE.Frustum) {
    this.near.show(this.nearSpots, frustum);
    this.far?.show(this.farSpots, frustum);
  }
  drawShadows(frustum: THREE.Frustum) {
    this.casters.show(this.castingSpots, frustum);
  }
}
