import * as THREE from "three";
import { color, mix, vec4 } from "three/tsl";
import { CONFIG } from "../../config";
import { distance } from "../../domain/math";
import type { Structure, Vec2 } from "../../domain/types";
import { SpriteCloud } from "../sprite-cloud";
import { TORCH_HEIGHT } from "./models";
/** A new light would rebuild every shader, so a fixed number serves the nearest torches. */
const LIGHT_COUNT = 4;
const LIGHT_POWER = 26;
const FADE_SECONDS = 0.35;
const FLAME_COUNT = 24;
const PUFFS_PER_FLAME = 9;
const FLAME_HEIGHT = 0.5;
const FLAME_WIDTH = 0.3;
const HIDDEN_HEIGHT = -1000;
export type TorchFrame = {
  time: number;
  dt: number;
  viewer: Vec2;
  /** Share of the light that fog takes on its way over this distance. */
  fogAfter: (distance: number) => number;
};
type Lamp = { light: THREE.PointLight; torch: Structure | null; glow: number };
/** Flames and light of the torches near the viewer. */
export class Torches {
  private readonly lamps: Lamp[] = Array.from({ length: LIGHT_COUNT }, () => ({
    light: new THREE.PointLight(
      "#ff9440",
      0,
      CONFIG.structures.torchLightRadius,
      1.6,
    ),
    torch: null,
    glow: 0,
  }));
  private readonly flames = new SpriteCloud(
    FLAME_COUNT * PUFFS_PER_FLAME,
    (material, { look, softness }) => {
      const heat = mix(color("#ff4a0c"), color("#ffc24a"), look.z);
      material.colorNode = vec4(heat.mul(look.x).mul(softness.pow(1.5)), 1);
      material.scaleNode = look.y;
      material.blending = THREE.AdditiveBlending;
      material.fog = false;
    },
  );
  constructor(
    scene: THREE.Scene,
    private readonly ground: (position: Vec2) => number,
  ) {
    this.flames.positions.array.fill(HIDDEN_HEIGHT);
    scene.add(this.flames.object, ...this.lamps.map(({ light }) => light));
  }
  update(structures: Structure[], frame: TorchFrame) {
    const near = structures
      .filter(({ kind }) => kind === "torch")
      .map((torch) => ({ torch, gap: distance(torch.position, frame.viewer) }))
      .sort((a, b) => a.gap - b.gap)
      .slice(0, FLAME_COUNT);
    this.shine(
      near.slice(0, LIGHT_COUNT).map(({ torch }) => torch),
      frame,
    );
    this.flames.object.visible = near.length > 0;
    if (near.length) this.burn(near, frame);
  }
  private shine(wanted: Structure[], { time, dt }: TorchFrame) {
    for (const lamp of this.lamps) {
      const isWanted = lamp.torch !== null && wanted.includes(lamp.torch);
      lamp.glow = THREE.MathUtils.clamp(
        lamp.glow + (isWanted ? dt : -dt) / FADE_SECONDS,
        0,
        1,
      );
      if (!lamp.glow) this.moveLamp(lamp, wanted);
    }
    this.lamps.forEach(({ light, glow }, i) => {
      const flicker =
        1 + 0.12 * Math.sin(time * 13.7 + i * 2) * Math.sin(time * 5.1 + i);
      light.intensity = LIGHT_POWER * glow * flicker;
    });
  }
  private moveLamp(lamp: Lamp, wanted: Structure[]) {
    const next = wanted.find((torch) =>
      this.lamps.every((other) => other.torch !== torch),
    );
    lamp.torch = next ?? null;
    if (!next) return;
    const { x, z } = next.position;
    const y = this.ground(next.position) + TORCH_HEIGHT + 0.35;
    lamp.light.position.set(x, y, z);
  }
  private burn(
    near: { torch: Structure; gap: number }[],
    { time, fogAfter }: TorchFrame,
  ) {
    const { positions, looks } = this.flames;
    for (let flame = 0; flame < FLAME_COUNT; flame++) {
      const source = near[flame];
      const foot = source
        ? this.ground(source.torch.position) + TORCH_HEIGHT
        : HIDDEN_HEIGHT;
      const { x, z } = source?.torch.position ?? { x: 0, z: 0 };
      const clearness = source ? 1 - fogAfter(source.gap) : 0;
      for (let puff = 0; puff < PUFFS_PER_FLAME; puff++) {
        const i = flame * PUFFS_PER_FLAME + puff;
        const age = (time * 1.7 + puff / PUFFS_PER_FLAME + flame * 0.37) % 1;
        const sway = 0.07 * age;
        positions.setXYZ(
          i,
          x + Math.sin(time * 7 + puff * 2.4 + flame) * sway,
          foot + age * FLAME_HEIGHT,
          z + Math.cos(time * 6 + puff * 1.9 + flame) * sway,
        );
        looks.setXYZ(
          i,
          1.5 * clearness * Math.sin(Math.PI * Math.min(1, age + 0.2)),
          FLAME_WIDTH * (1 - age * 0.75),
          1 - age,
        );
      }
    }
    this.flames.upload();
  }
}
