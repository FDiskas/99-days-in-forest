import * as THREE from "three";
import { uniform, uniformArray } from "three/tsl";
import { CONFIG } from "../config";
import { distance } from "../domain/math";
import type { Vec2 } from "../domain/types";
import { DETAILS, type Detail } from "./detail";
import { FlameHalos, type HaloFrame } from "./flame-halos";
import { FLAME_SHADOW_LAYER, SHADOW_ONLY_LAYER } from "./layers";
/** Seconds between two shadow pictures of a light. */
const SHADOW_PAUSE = { moving: 1 / 30, still: 0.5 } as const;
/** Every light draws its surroundings six times. More in one frame would be felt. */
const SHADOWS_PER_FRAME = 1;
const NEAREST_CASTER = 0.15;
const TORCH_REACH: number = CONFIG.structures.torchLightRadius;
type FlameLook = { color: string; decay: number; mapSize: number };
const HEARTH: FlameLook = { color: "#ff8a3a", decay: 1.5, mapSize: 1024 };
const TORCH: FlameLook = { color: "#ff9440", decay: 1.6, mapSize: 512 };
/** The light of one fire. */
export class FlameLight {
  /** The space that this light reaches. */
  readonly pool = new THREE.Sphere(new THREE.Vector3(), 0);
  readonly object: THREE.PointLight;
  private nextShadow = 0;
  constructor({ color, decay, mapSize }: FlameLook) {
    this.object = new THREE.PointLight(color, 0, 1, decay);
    const { shadow } = this.object;
    shadow.mapSize.setScalar(mapSize);
    shadow.camera.near = NEAREST_CASTER;
    shadow.camera.layers.enable(SHADOW_ONLY_LAYER);
    shadow.camera.layers.enable(FLAME_SHADOW_LAYER);
    shadow.bias = -0.0015;
    shadow.normalBias = 0.05;
    shadow.radius = 2.5;
    shadow.autoUpdate = false;
    shadow.needsUpdate = true;
  }
  get isBurning() {
    return this.object.intensity > 0;
  }
  /** Zero power keeps the light in the scene, because its removal rebuilds every shader. */
  shine(power: number, reach: number) {
    this.object.intensity = power;
    this.object.distance = this.pool.radius = reach;
  }
  moveTo(x: number, y: number, z: number) {
    this.object.position.set(x, y, z);
    this.pool.center.set(x, y, z);
  }
  /** The next picture of the shadows must not wait. */
  hasNewPlace() {
    this.nextShadow = 0;
  }
  waitsForShadow(clock: number) {
    return this.isBurning && clock >= this.nextShadow;
  }
  /** Seconds since the shadows should have been drawn. */
  delay(clock: number) {
    return clock - this.nextShadow;
  }
  refreshShadow(clock: number, movers: Vec2[]) {
    const { x, z } = this.pool.center;
    const isMoving = movers.some(
      (mover) => distance(mover, { x, z }) < this.pool.radius,
    );
    this.nextShadow = clock + SHADOW_PAUSE[isMoving ? "moving" : "still"];
    this.object.shadow.needsUpdate = true;
  }
}
const torches = (count: number) =>
  Array.from({ length: count }, () => new FlameLight(TORCH));
const MOST_LIGHTS =
  1 + DETAILS.finest.shadowTorches + DETAILS.finest.plainTorches;
/** The lights of the campfire and of the torches, and what they show through the fog. */
export class FlameLights {
  readonly hearth = new FlameLight(HEARTH);
  private readonly allShadowTorches = torches(DETAILS.finest.shadowTorches);
  private readonly allPlainTorches = torches(DETAILS.finest.plainTorches);
  private detail: Detail = DETAILS.fine;
  private readonly places = Array.from(
    { length: MOST_LIGHTS },
    () => new THREE.Vector4(),
  );
  /** For the shader of the fog. Each pool is a place and a reach. */
  readonly fog = {
    pools: uniformArray<"vec4">(this.places, "vec4"),
    count: uniform(0, "int"),
    sight: uniform(0),
  };
  private readonly halos: FlameHalos;
  constructor(private readonly scene: THREE.Scene) {
    this.halos = new FlameHalos(scene, MOST_LIGHTS);
  }
  setDetail(detail: Detail) {
    this.detail = detail;
    this.scene.remove(
      this.hearth.object,
      ...this.allShadowTorches.map(({ object }) => object),
      ...this.allPlainTorches.map(({ object }) => object),
    );
    this.hearth.object.castShadow = detail.shadowTorches > 0;
    for (const { object } of this.shadowTorches) object.castShadow = true;
    this.scene.add(...this.used.map(({ object }) => object));
  }
  /** These lights throw shadows, so they belong to the nearest torches. */
  get shadowTorches() {
    return this.allShadowTorches.slice(0, this.detail.shadowTorches);
  }
  get plainTorches() {
    return this.allPlainTorches.slice(0, this.detail.plainTorches);
  }
  private get used() {
    return [this.hearth, ...this.shadowTorches, ...this.plainTorches];
  }
  private get casters() {
    return this.detail.shadowTorches
      ? [this.hearth, ...this.shadowTorches]
      : [];
  }
  /** The spaces whose objects throw shadows of a flame. */
  get shadowPools() {
    return this.casters
      .filter(({ isBurning }) => isBurning)
      .map(({ pool }) => pool);
  }
  /** Tells the fog where the flames burn now. */
  update(frame: HaloFrame) {
    const burning = this.used.filter(({ isBurning }) => isBurning);
    burning.forEach(({ pool: { center, radius } }, i) =>
      this.places[i]!.set(center.x, center.y, center.z, radius),
    );
    const { flameSight } = this.detail;
    this.fog.count.value = flameSight ? burning.length : 0;
    this.fog.sight.value = flameSight;
    this.halos.update(flameSight ? burning.map(({ pool }) => pool) : [], frame);
  }
  /** Metres that the view needs, so that it does not cut off a visible light. */
  viewDistanceFrom(viewer: THREE.Vector3) {
    const { flameSight } = this.detail;
    const ends = this.used
      .filter(({ isBurning }) => isBurning)
      .map(({ pool }) => pool.center.distanceTo(viewer) + pool.radius)
      .filter((end) => end - TORCH_REACH < flameSight);
    return Math.min(flameSight, Math.max(0, ...ends));
  }
  /** Draws the shadows of the lights that the camera sees and that wait the longest. */
  castShadows(clock: number, view: THREE.Frustum, movers: Vec2[]) {
    this.casters
      .filter(
        (light) =>
          light.waitsForShadow(clock) && view.intersectsSphere(light.pool),
      )
      .sort((a, b) => b.delay(clock) - a.delay(clock))
      .slice(0, SHADOWS_PER_FRAME)
      .forEach((light) => light.refreshShadow(clock, movers));
  }
  /** Prepares the shaders of all shadows before the first picture. */
  prepareShadows() {
    for (const { object } of this.casters) object.shadow.needsUpdate = true;
  }
  dispose() {
    for (const { object } of [
      this.hearth,
      ...this.allShadowTorches,
      ...this.allPlainTorches,
    ])
      object.dispose();
  }
}
