import * as THREE from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import {
  attribute,
  cameraPosition,
  color,
  float,
  Fn,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { rng } from "../domain/math";
import { daylight } from "./materials";
const DROPS = 2600;
/** The rain falls in a box around the camera. A drop that leaves it enters again. */
const BOX = new THREE.Vector3(26, 15, 26);
/** Metres per second. The wind drives the rain sideways. */
const VELOCITY = new THREE.Vector3(5.5, -19, 3.2);
const STREAK_SECONDS = 0.034;
const HALF_WIDTH = 0.0055;
/** Closer drops get thinner. Otherwise they look like bars in front of the eye. */
const FULL_WIDTH_DISTANCE = 4.5;
const OPACITY = 0.42;
const VERTICES_PER_DROP = 4;
/** Streaks that the graphics card moves alone. Only the clock and the strength change. */
export class Rain {
  readonly object: THREE.Mesh;
  /** How far the drops have come, inside of the box. */
  private readonly drift = uniform(new THREE.Vector3());
  private readonly strength = uniform(0);
  constructor() {
    this.object = new THREE.Mesh(this.geometry(), this.material());
    this.object.frustumCulled = false;
    this.object.renderOrder = 2;
  }
  private geometry() {
    const random = rng(97);
    const homes: number[] = [],
      corners: number[] = [],
      indices: number[] = [];
    for (let drop = 0; drop < DROPS; drop++) {
      const home = [random() * BOX.x, random() * BOX.y, random() * BOX.z];
      const first = drop * VERTICES_PER_DROP;
      for (const [side, end] of [
        [-1, 0],
        [1, 0],
        [-1, 1],
        [1, 1],
      ]) {
        homes.push(...home);
        corners.push(side!, end!, drop / DROPS);
      }
      indices.push(first, first + 1, first + 2);
      indices.push(first + 2, first + 1, first + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(homes, 3),
    );
    geometry.setAttribute(
      "corner",
      new THREE.Float32BufferAttribute(corners, 3),
    );
    geometry.setIndex(indices);
    return geometry;
  }
  private material() {
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const home = attribute("position", "vec3") as unknown as Node<"vec3">;
    const corner = attribute("corner", "vec3") as unknown as Node<"vec3">;
    const box = vec3(BOX.x, BOX.y, BOX.z);
    const velocity = vec3(VELOCITY.x, VELOCITY.y, VELOCITY.z);
    material.positionNode = Fn(() => {
      const fallen = home.add(this.drift).sub(cameraPosition);
      const near = fallen.div(box).fract().sub(0.5).mul(box).toVar();
      const side = velocity.cross(near).normalize();
      const width = near
        .length()
        .div(FULL_WIDTH_DISTANCE)
        .min(1)
        .mul(HALF_WIDTH);
      return near
        .add(cameraPosition)
        .add(velocity.mul(corner.y.mul(STREAK_SECONDS)))
        .add(side.mul(corner.x.mul(width)));
    })();
    // A weak storm shows only a part of the drops.
    const isFalling = this.strength.step(corner.z);
    const tail = corner.y.mul(0.7).add(0.3);
    material.colorNode = vec4(
      color("#b9c8d2").mul(daylight.mul(0.75).add(0.2)),
      float(OPACITY).mul(isFalling).mul(tail),
    );
    return material;
  }
  update(strength: number, time: number) {
    this.object.visible = strength > 0;
    this.strength.value = strength;
    this.drift.value.set(
      (VELOCITY.x * time) % BOX.x,
      (VELOCITY.y * time) % BOX.y,
      (VELOCITY.z * time) % BOX.z,
    );
  }
}
