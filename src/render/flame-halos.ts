import * as THREE from "three";
import { color, vec4 } from "three/tsl";
import { SpriteCloud } from "./sprite-cloud";
/** Size and height of the lit fog as shares of the reach of the light. */
const WIDTH = 1.15;
const RISE = 0.14;
/** Brightness of the fog around a flame when all of the air between is foggy. */
const BRIGHTNESS = 0.2;
/** A light with this reach has the full brightness. That of a torch is weaker. */
const FULL_REACH = 28;
export type HaloFrame = {
  viewer: THREE.Vector3;
  /** 0 by day, 1 in the night. */
  darkness: number;
  /** Share of the light of the forest that fog takes over this distance. */
  fogAfter: (distance: number) => number;
  /** The same for the light of a flame. */
  fogOnFlame: (distance: number) => number;
};
/** Fog glows around a distant flame. Trees in front of it stand out as dark shapes. */
export class FlameHalos {
  private readonly cloud: SpriteCloud;
  constructor(
    scene: THREE.Scene,
    private readonly capacity: number,
  ) {
    this.cloud = new SpriteCloud(capacity, (material, { look, softness }) => {
      const light = color("#ff8a3c").mul(look.x).mul(softness.pow(2.2));
      material.colorNode = vec4(light, 1);
      material.scaleNode = look.y;
      material.blending = THREE.AdditiveBlending;
      material.fog = false;
    });
    scene.add(this.cloud.object);
  }
  update(pools: THREE.Sphere[], frame: HaloFrame) {
    const { positions, looks, object } = this.cloud;
    object.visible = pools.length > 0 && frame.darkness > 0;
    if (!object.visible) return;
    for (let i = 0; i < this.capacity; i++) {
      const pool = pools[i];
      if (!pool) {
        looks.setXY(i, 0, 0);
        continue;
      }
      const { center, radius } = pool;
      const distance = center.distanceTo(frame.viewer);
      const glow = frame.fogAfter(distance) * (1 - frame.fogOnFlame(distance));
      positions.setXYZ(i, center.x, center.y + radius * RISE, center.z);
      looks.setXY(
        i,
        BRIGHTNESS *
          Math.min(1, radius / FULL_REACH) ** 1.5 *
          glow *
          frame.darkness,
        radius * WIDTH,
      );
    }
    this.cloud.upload();
  }
}
