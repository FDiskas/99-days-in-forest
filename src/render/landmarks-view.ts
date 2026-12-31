import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { uniform } from "three/tsl";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import { chestsOf } from "../domain/landmarks";
import { distance, heightAt } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import type { Landmark } from "../domain/types";
import { pbr } from "./assets";
import { shapesOf, trophiesOf, type Surface } from "./landmark-models";
import { forestMaterial } from "./materials";
import { SmokeSignals, type SignalFrame } from "./smoke-signals";
import { createWoodTexture } from "./structures/wood-texture";
/** The largest landmark reaches this far from its middle. */
const LARGEST_RADIUS = 8;
const LAMP_PERIOD = 2.2;
const LAMP_ON_SHARE = 0.35;
const LAMP_COLOR = new THREE.Color("#ff2a12");
/** Two-dimensional pictures repeat every so many metres on shapes without own coordinates. */
const PICTURE_SIZE = 1.6;
type Prepared = { landmark: Landmark; chestIds: string[]; group: THREE.Group };
/** Every shape gets coordinates for pictures and one layout, so that they can be joined. */
function unified(geometry: THREE.BufferGeometry) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (!flat.hasAttribute("uv")) {
    const position = flat.getAttribute("position");
    const uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i++) {
      uv[i * 2] = (position.getX(i) + position.getZ(i)) / PICTURE_SIZE;
      uv[i * 2 + 1] = position.getY(i) / PICTURE_SIZE;
    }
    flat.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  }
  for (const name of Object.keys(flat.attributes))
    if (!["position", "normal", "uv"].includes(name))
      flat.deleteAttribute(name);
  return flat;
}
/** The buildings, wrecks and rocks that are worth a long walk, and their smoke. */
export class LandmarksView {
  private readonly places: Prepared[];
  private readonly smoke: SmokeSignals;
  private readonly lampPower = uniform(0);
  private readonly materials: Record<Surface, THREE.Material>;
  constructor(
    private readonly scene: THREE.Scene,
    private readonly sim: Simulation,
  ) {
    this.materials = this.createMaterials();
    const { landmarks } = sim.world;
    this.places = landmarks.map((landmark) => ({
      landmark,
      chestIds: chestsOf(landmark).map(({ id }) => id),
      group: this.build(landmark),
    }));
    this.smoke = new SmokeSignals(scene, landmarks, sim.state.seed);
  }
  private createMaterials(): Record<Surface, THREE.Material> {
    const stained = pbr("stone");
    const lamp = forestMaterial({ color: "#3a0b07", roughness: 0.4 });
    (lamp as MeshStandardNodeMaterial).emissiveNode = uniform(LAMP_COLOR).mul(
      this.lampPower,
    );
    return {
      logs: forestMaterial({ ...pbr("bark"), color: "#8d7660", roughness: 1 }),
      wood: forestMaterial({
        map: createWoodTexture(),
        color: "#a39a8c",
        roughness: 0.95,
      }),
      stone: forestMaterial({ ...stained, color: "#a7aaa0", roughness: 0.95 }),
      rust: forestMaterial({
        ...stained,
        color: "#a8623a",
        metalness: 0.25,
        roughness: 0.85,
      }),
      paint: forestMaterial({
        ...stained,
        color: "#dfe3dc",
        metalness: 0.35,
        roughness: 0.62,
      }),
      hide: forestMaterial({
        map: stained.map,
        color: "#8a6a49",
        roughness: 1,
        side: THREE.DoubleSide,
      }),
      dark: forestMaterial({ color: "#15130f", roughness: 1 }),
      steel: forestMaterial({
        color: "#8b9294",
        metalness: 0.6,
        roughness: 0.55,
        side: THREE.DoubleSide,
      }),
      lamp,
    };
  }
  private build(landmark: Landmark) {
    const group = new THREE.Group();
    const bySurface = new Map<Surface, THREE.BufferGeometry[]>();
    for (const { surface, geometry } of shapesOf(landmark.kind))
      bySurface.set(surface, [
        ...(bySurface.get(surface) ?? []),
        unified(geometry),
      ]);
    for (const [surface, geometries] of bySurface) {
      const mesh = new THREE.Mesh(
        mergeGeometries(geometries),
        this.materials[surface],
      );
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    for (const trophy of trophiesOf(landmark.kind)) group.add(trophy);
    const { x, z } = landmark.position;
    group.position.set(x, heightAt(x, z, this.sim.state.seed), z);
    group.rotation.y = landmark.yaw;
    return group;
  }
  /** Shows everything once, so that the first real sight does not wait for shaders. */
  prepare() {
    for (const { group } of this.places) this.scene.add(group);
  }
  /** @param reach Metres from the player to the end of the view. */
  sync(reach: number) {
    const { position } = this.sim.state.player;
    for (const { landmark, group } of this.places) {
      const isInView =
        distance(landmark.position, position) < reach + LARGEST_RADIUS;
      if (!isInView) group.removeFromParent();
      else if (!group.parent) this.scene.add(group);
    }
  }
  update(frame: SignalFrame) {
    const blink = (frame.time % LAMP_PERIOD) / LAMP_PERIOD < LAMP_ON_SHARE;
    this.lampPower.value = blink ? 5 : 0.2;
    const looted = new Set(this.sim.state.lootedChests);
    const stillHoldsSomething = ({ id }: Landmark) =>
      this.places
        .find(({ landmark }) => landmark.id === id)!
        .chestIds.some((chest) => !looted.has(chest));
    this.smoke.update(stillHoldsSomething, frame);
  }
  dispose() {
    for (const { group } of this.places)
      group.traverse((part) => {
        if (part instanceof THREE.Mesh) part.geometry.dispose();
      });
    for (const material of Object.values(this.materials)) material.dispose();
  }
}
