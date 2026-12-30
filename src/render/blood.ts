import * as THREE from "three";
import { color, float, vec4 } from "three/tsl";
import type { Vec2 } from "../domain/types";
import { SpriteCloud } from "./sprite-cloud";
const DROP_COUNT = 160;
const DROP_SIZE = 0.055;
const GRAVITY = 9.8;
const HIDDEN_HEIGHT = -1000;
type Drop = { position: THREE.Vector3; velocity: THREE.Vector3; life: number };
/** Short bursts of dark drops where a blow lands. */
export class BloodView {
  private readonly drops: Drop[] = Array.from({ length: DROP_COUNT }, () => ({
    position: new THREE.Vector3(0, HIDDEN_HEIGHT, 0),
    velocity: new THREE.Vector3(),
    life: 0,
  }));
  private readonly cloud = new SpriteCloud(DROP_COUNT, (material, nodes) => {
    material.colorNode = vec4(color("#3d0605"), nodes.softness);
    material.scaleNode = float(DROP_SIZE);
    material.alphaTest = 0.1;
    material.transparent = false;
    material.depthWrite = true;
  });
  private next = 0;
  constructor(
    scene: THREE.Scene,
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.cloud.positions.array.fill(HIDDEN_HEIGHT);
    scene.add(this.cloud.object);
  }
  burst({ x, z }: Vec2, count: number) {
    const y = this.ground(x, z) + 0.8;
    for (let i = 0; i < count; i++) {
      const drop = this.drops[this.next]!;
      this.next = (this.next + 1) % DROP_COUNT;
      const angle = Math.random() * Math.PI * 2;
      const push = 0.5 + Math.random() * 2.2;
      drop.position.set(x, y + Math.random() * 0.3, z);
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
