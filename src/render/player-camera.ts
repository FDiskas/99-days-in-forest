import * as THREE from "three";
import { RUN_SPEED } from "../domain/constants";
import { heightAt } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import type { Vec2 } from "../domain/types";
const EYE_HEIGHT = 1.66;
/** A fallen player looks up from the ground. */
const FALLEN_EYE_HEIGHT = 0.42;
const FALLEN_TILT = 0.45;
const FALL_SMOOTHING = 5;
const BASE_FOV = 73;
const SPRINT_FOV = 79;
const SHAKE_DECAY = 1.9;
const REDUCED_MOTION_FACTOR = 0.2;
const { lerp } = THREE.MathUtils;
export type CameraFrame = {
  /** The feet that carry the camera: the own ones or those of a watched friend. */
  position: Vec2;
  groundY: number;
  speed: number;
  dt: number;
};
/** Follows the player's head and passes on the weight of every blow. */
export class PlayerCamera {
  readonly camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.08, 250);
  private trauma = 0;
  private stride = 0;
  private time = 0;
  /** 0 upright, 1 on the ground. */
  private fall = 0;
  private readonly motionScale = matchMedia("(prefers-reduced-motion: reduce)")
    .matches
    ? REDUCED_MOTION_FACTOR
    : 1;
  constructor(private readonly sim: Simulation) {}
  shake(strength: number) {
    this.trauma = Math.min(1, this.trauma + strength * this.motionScale);
  }
  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
  update({ position, groundY, speed, dt }: CameraFrame, viewDistance: number) {
    this.time += dt;
    this.stride += speed * dt * 1.75;
    this.trauma = Math.max(0, this.trauma - SHAKE_DECAY * dt);
    this.updateLens(speed, viewDistance, dt);
    const { player } = this.sim.state;
    const isDown = player.condition === "down";
    this.fall +=
      (Number(isDown) - this.fall) * (1 - Math.exp(-FALL_SMOOTHING * dt));
    const eyeHeight = lerp(EYE_HEIGHT, FALLEN_EYE_HEIGHT, this.fall);
    const bob = Math.min(1, speed / RUN_SPEED) * this.motionScale;
    const eye = new THREE.Vector3(
      position.x,
      groundY + eyeHeight - Math.abs(Math.sin(this.stride)) * 0.07 * bob,
      position.z,
    );
    const gaze = new THREE.Vector3(
      Math.sin(player.yaw) * Math.cos(player.pitch),
      Math.sin(player.pitch),
      Math.cos(player.yaw) * Math.cos(player.pitch),
    );
    if (player.thirdPerson || player.condition === "out")
      this.placeBehind(eye, gaze);
    else {
      this.camera.position.copy(eye);
      this.camera.lookAt(eye.add(gaze));
    }
    this.camera.rotateZ(
      Math.sin(this.stride) * 0.006 * bob + this.fall * FALLEN_TILT,
    );
    this.applyShake();
  }
  private updateLens(speed: number, viewDistance: number, dt: number) {
    const isSprinting = speed > RUN_SPEED * 0.9;
    const fov = isSprinting && this.motionScale === 1 ? SPRINT_FOV : BASE_FOV;
    this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-6 * dt));
    this.camera.far = viewDistance;
    this.camera.updateProjectionMatrix();
  }
  private placeBehind(eye: THREE.Vector3, gaze: THREE.Vector3) {
    const { player, seed } = this.sim.state;
    const { position } = this.camera;
    const sin = Math.sin(player.yaw),
      cos = Math.cos(player.yaw);
    position.set(
      eye.x - sin * 3.6 - cos * 0.68,
      eye.y + 0.75,
      eye.z - cos * 3.6 + sin * 0.68,
    );
    const floor = heightAt(position.x, position.z, seed) + 0.7;
    position.y = Math.max(position.y, floor);
    this.camera.lookAt(eye.addScaledVector(gaze, 7));
  }
  private applyShake() {
    const amount = this.trauma ** 2;
    if (!amount) return;
    const wave = (speed: number, shift: number) =>
      Math.sin(this.time * speed + shift) * amount;
    this.camera.rotateX(wave(47, 0) * 0.055);
    this.camera.rotateY(wave(39, 2) * 0.045);
    this.camera.rotateZ(wave(33, 4) * 0.075);
  }
}
