import * as THREE from "three";
import { color, float, vec4 } from "three/tsl";
import type { Vec2 } from "../domain/types";
import { SpriteCloud } from "./sprite-cloud";
const GRAVITY = 9.8;
const HIDDEN_HEIGHT = -1000;
type Drop = { position: THREE.Vector3; velocity: THREE.Vector3; life: number };
export type BurstLook = {
  /** The oldest pieces disappear when there are more than this. */
  capacity: number;
  color: string;
  /** Metres. */
  size: number;
};
export const BLOOD: BurstLook = {
  capacity: 160,
  color: "#3d0605",
  size: 0.055,
};
export const WOOD_CHIPS: BurstLook = {
  capacity: 160,
  color: "#c79a62",
  size: 0.05,
};
export const LEAVES: BurstLook = {
  capacity: 120,
  color: "#5b6b34",
  size: 0.13,
};
export type Burst = {
  position: Vec2;
  count: number;
  /** Metres above the ground. */
  height?: number;
  /** Metres to every side in which the pieces start. */
  spread?: number;
};
/** Short bursts of small pieces that fall to the ground. */
export class BurstView {
  private readonly drops: Drop[];
  private readonly cloud: SpriteCloud;
  private next = 0;
  constructor(
    scene: THREE.Scene,
    private readonly ground: (x: number, z: number) => number,
    { capacity, color: tint, size }: BurstLook,
  ) {
    this.drops = Array.from({ length: capacity }, () => ({
      position: new THREE.Vector3(0, HIDDEN_HEIGHT, 0),
      velocity: new THREE.Vector3(),
      life: 0,
    }));
    this.cloud = new SpriteCloud(capacity, (material, nodes) => {
      material.colorNode = vec4(color(tint), nodes.softness);
      material.scaleNode = float(size);
      material.alphaTest = 0.1;
      material.transparent = false;
      material.depthWrite = true;
    });
    this.cloud.positions.array.fill(HIDDEN_HEIGHT);
    scene.add(this.cloud.object);
  }
  burst({ position: { x, z }, count, height = 0.8, spread = 0 }: Burst) {
    const y = this.ground(x, z) + height;
    for (let i = 0; i < count; i++) {
      const drop = this.drops[this.next]!;
      this.next = (this.next + 1) % this.drops.length;
      const angle = Math.random() * Math.PI * 2;
      const push = 0.5 + Math.random() * 2.2;
      const start = Math.random() * spread;
      drop.position.set(
        x + Math.sin(angle) * start,
        y + Math.random() * 0.3,
        z + Math.cos(angle) * start,
      );
      drop.velocity.set(
        Math.sin(angle) * push,
        0.8 + Math.random() * 2.4,
        Math.cos(angle) * push,
      );
      drop.life = 1.6;
    }
  }
  update(dt: number) {
    const { positions } = this.cloud;
    this.drops.forEach((drop, i) => {
      if (drop.life <= 0) return;
      drop.life -= dt;
      const floor = this.ground(drop.position.x, drop.position.z) + 0.02;
      if (drop.position.y > floor) {
        drop.velocity.y -= GRAVITY * dt;
        drop.position.addScaledVector(drop.velocity, dt);
        drop.position.y = Math.max(floor, drop.position.y);
      }
      if (drop.life <= 0) drop.position.y = HIDDEN_HEIGHT;
      positions.setXYZ(i, ...drop.position.toArray());
    });
    this.cloud.upload();
  }
}
