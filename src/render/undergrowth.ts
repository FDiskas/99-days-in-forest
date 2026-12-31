import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { foliageMaterial } from "./assets";
import type { Fineness } from "./detail";
import { DRAW_ORDER } from "./layers";

import { heightAt, radius, rng } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import { GRINDER, isInside, TABLE } from "../domain/structures";
const SIZE = 16;
/** Tiles around the player, and the plants of one tile. */
const DENSITY: Record<
  Fineness,
  { tiles: number; grass: number; ferns: number }
> = {
  fine: { tiles: 2, grass: 715, ferns: 22 },
  coarse: { tiles: 1, grass: 160, ferns: 7 },
};
const WORKSHOP_MARGIN = 0.6;
/** Nothing grows on the trodden ground of the camp and its workshop. */
const isTrodden = (x: number, z: number) =>
  radius({ x, z }) < 6 ||
  [TABLE, GRINDER].some((box) => isInside(box, { x, z }, WORKSHOP_MARGIN));
const dummy = new THREE.Object3D();
/** Low plants take their light from the sky above, like the ground they cover. */
function faceUp(geometry: THREE.BufferGeometry) {
  const normal = geometry.getAttribute("normal");
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
  return geometry;
}
function grassCards() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.PlaneGeometry(0.72, 0.36);
    g.translate(0, 0.18, 0);
    g.rotateY((i * Math.PI) / 3);
    parts.push(g);
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return faceUp(g);
}
function fernGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2,
      leaf = new THREE.PlaneGeometry(0.28, 0.92, 1, 3);
    const p = leaf.attributes.position!;
    for (let j = 0; j < p.count; j++) {
      const t = p.getY(j) + 0.46;
      p.setXYZ(j, p.getX(j), 0.64 * Math.sin(t * 2.35), t * 0.85);
    }
    leaf.rotateY(a);
    parts.push(leaf);
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return faceUp(g);
}
export class Undergrowth {
  private grass = grassCards();
  private fern = fernGeometry();
  private grassMat = foliageMaterial("grass");
  private fernMat = foliageMaterial("fern");
  private tiles = new Map<string, THREE.Group>();
  private last = "";
  private density = DENSITY.fine;
  constructor(
    private scene: THREE.Scene,
    private sim: Simulation,
  ) {}
  setDetail(fineness: Fineness) {
    if (this.density === DENSITY[fineness]) return;
    this.density = DENSITY[fineness];
    this.last = "";
    this.removeTiles(() => true);
  }
  private removeTiles(isGone: (key: string) => boolean) {
    for (const [key, tile] of this.tiles) {
      if (!isGone(key)) continue;
      this.scene.remove(tile);
      for (const plants of tile.children)
        if (plants instanceof THREE.InstancedMesh) plants.dispose();
      this.tiles.delete(key);
    }
  }
  sync() {
    const p = this.sim.state.player.position,
      tx = Math.floor(p.x / SIZE),
      tz = Math.floor(p.z / SIZE);
    const key = tx + ":" + tz;
    if (key === this.last) return;
    this.last = key;
    const keep = new Set<string>(),
      { tiles: radiusTiles, grass, ferns } = this.density;
    for (let z = tz - radiusTiles; z <= tz + radiusTiles; z++)
      for (let x = tx - radiusTiles; x <= tx + radiusTiles; x++) {
        const k = x + ":" + z;
        keep.add(k);
        if (this.tiles.has(k)) continue;
        const group = new THREE.Group(),
          random = rng(
            (this.sim.state.seed + x * 73856093 + z * 19349663) >>> 0,
          );
        // The place of the tile lets the renderer draw the nearest one first.
        group.position.set((x + 0.5) * SIZE, 0, (z + 0.5) * SIZE);
        for (const [geometry, material, count, fern] of [
          [this.grass, this.grassMat, grass, false],
          [this.fern, this.fernMat, ferns, true],
        ] as const) {
          const mesh = new THREE.InstancedMesh(geometry, material, count);
          let n = 0;
          for (let i = 0; i < count; i++) {
            const wx = (x + random()) * SIZE,
              wz = (z + random()) * SIZE;
            if (
              isTrodden(wx, wz) ||
              random() < 0.23 + 0.14 * Math.sin(wx * 0.23) * Math.cos(wz * 0.21)
            )
              continue;
            const s = fern ? 0.45 + random() * 0.9 : 0.45 + random() * 0.8;
            dummy.position
              .set(wx, heightAt(wx, wz, this.sim.state.seed) - 0.025, wz)
              .sub(group.position);
            dummy.scale.setScalar(s);
            dummy.rotation.set(0, random() * 6.283, 0);
            dummy.updateMatrix();
            mesh.setMatrixAt(n, dummy.matrix);
            mesh.setColorAt(
              n,
              new THREE.Color().setHSL(
                0.18 + random() * 0.07,
                0.14,
                0.76 + random() * 0.22,
              ),
            );
            n++;
          }
          mesh.count = n;
          mesh.receiveShadow = true;
          mesh.renderOrder = DRAW_ORDER.undergrowth;
          mesh.computeBoundingSphere();
          group.add(mesh);
        }
        this.scene.add(group);
        this.tiles.set(k, group);
      }
    this.removeTiles((tile) => !keep.has(tile));
  }
}
