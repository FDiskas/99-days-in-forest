import * as THREE from "three";
import { color, mix, uniform, vec4 } from "three/tsl";
import { heightAt } from "../domain/math";
import type { Landmark } from "../domain/types";
import { SpriteCloud } from "./sprite-cloud";
const PUFFS = 40;
/** Metres above the ground at which the column has dissolved. */
const COLUMN_HEIGHT = 95;
const RISE_SECONDS = 46;
const WIND = { x: 0.3, z: 0.17 } as const;
const PUFF_SIZE = { start: 6, end: 20 } as const;
/** The fog hides everything at the end of the view, so columns are drawn before it. */
const SHOWN_SHARE = 0.82;
const STRONGEST = 0.95;
/** Columns at the other end of the forest are fainter. */
const FAINT_DISTANCE = 420;
const FAINTEST = 0.7;
/** Smoke fades for somebody who already stands beside it. */
const CLOSE_DISTANCE = 32;
/** The light of the fire reaches this many column heights at night, so that it shows above the trees. */
const LIT_REACH = 1.4;
/** Share of the fire light in smoke directly above the fire. */
const GLOW = 0.38;
const HIDDEN_HEIGHT = -1000;
const { lerp, smoothstep } = THREE.MathUtils;
/** Much darker than the clouds, because a grey column is lost in front of them. */
const DAY_SMOKE = new THREE.Color("#101213");
const NIGHT_SMOKE = new THREE.Color("#141a22");
export type SignalFrame = {
  time: number;
  camera: THREE.Vector3;
  /** Metres to the far limit of the camera. Nothing behind it is drawn. */
  sight: number;
  darkness: number;
  /** 0 in clear air. Storms and foggy nights hide the smoke. */
  haze: number;
};
/** Columns of smoke above the landmarks that still hold something. */
export class SmokeSignals {
  private readonly tint = uniform(DAY_SMOKE.clone());
  private readonly cloud: SpriteCloud;
  constructor(
    scene: THREE.Scene,
    private readonly landmarks: Landmark[],
    private readonly seed: number,
  ) {
    this.cloud = new SpriteCloud(
      landmarks.length * PUFFS,
      (material, { look, softness }) => {
        const lit = mix(this.tint, color("#8f3f17"), look.z);
        material.colorNode = vec4(lit, look.x.mul(softness));
        material.scaleNode = look.y;
        material.fog = false;
      },
    );
    this.cloud.positions.array.fill(HIDDEN_HEIGHT);
    scene.add(this.cloud.object);
  }
  update(isSmoking: (landmark: Landmark) => boolean, frame: SignalFrame) {
    this.tint.value
      .copy(DAY_SMOKE)
      .lerp(NIGHT_SMOKE, Math.min(1, frame.darkness * 1.1));
    this.landmarks.forEach((landmark, i) => {
      if (isSmoking(landmark)) this.raise(landmark, i, frame);
      else this.hide(i);
    });
    this.cloud.upload();
  }
  private hide(column: number) {
    for (let puff = 0; puff < PUFFS; puff++)
      this.cloud.looks.setX(column * PUFFS + puff, 0);
  }
  private raise({ position }: Landmark, column: number, frame: SignalFrame) {
    const { time, camera, sight, darkness, haze } = frame;
    const { positions, looks } = this.cloud;
    const away = Math.hypot(position.x - camera.x, position.z - camera.z);
    // A nearer and smaller column covers the same part of the picture.
    const scale = Math.min(1, (sight * SHOWN_SHARE) / Math.max(1, away));
    const foot = heightAt(position.x, position.z, this.seed);
    const strength =
      STRONGEST *
      lerp(1, FAINTEST, Math.min(1, away / FAINT_DISTANCE)) *
      smoothstep(away, CLOSE_DISTANCE * 0.4, CLOSE_DISTANCE) *
      (1 - 0.75 * haze);
    const at = (axis: "x" | "z", value: number) =>
      camera[axis] + (value - camera[axis]) * scale;
    for (let puff = 0; puff < PUFFS; puff++) {
      const i = column * PUFFS + puff;
      const age = (time / RISE_SECONDS + puff / PUFFS + column * 0.37) % 1;
      const height = age * COLUMN_HEIGHT;
      const curl = Math.sin(time * 0.25 + puff * 1.9 + column) * (1 + age * 4);
      positions.setXYZ(
        i,
        at("x", position.x + height * WIND.x + curl),
        camera.y + (foot + 3 + height - camera.y) * scale,
        at("z", position.z + height * WIND.z + curl * 0.6),
      );
      looks.setXYZ(
        i,
        strength * Math.min(1, age * 9) * (1 - age) ** 0.7,
        lerp(PUFF_SIZE.start, PUFF_SIZE.end, age ** 0.8) * scale,
        darkness * GLOW * smoothstep(1 - age / LIT_REACH, 0, 1),
      );
    }
  }
}
