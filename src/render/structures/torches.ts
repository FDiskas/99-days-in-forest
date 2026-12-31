import * as THREE from "three";
import { color, mix, vec4 } from "three/tsl";
import { CONFIG } from "../../config";
import { distance } from "../../domain/math";
import type { Structure, Vec2 } from "../../domain/types";
import type { FlameLight, FlameLights } from "../flame-lights";
import { SpriteCloud } from "../sprite-cloud";
import { TORCH_HEIGHT } from "./models";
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
  /** Share of the light of a flame that fog takes on its way over this distance. */
  fogOnFlame: (distance: number) => number;
};
type Lamp = { torch: Structure | null; glow: number };
/** Flames and light of the torches near the viewer. */
export class Torches {
  /** The torch that each light serves now. */
  private readonly lamps = new Map<FlameLight, Lamp>();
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
    private readonly lights: FlameLights,
    private readonly ground: (position: Vec2) => number,
  ) {
    this.flames.positions.array.fill(HIDDEN_HEIGHT);
    scene.add(this.flames.object);
  }
  update(structures: Structure[], frame: TorchFrame) {
    const near = structures
      .filter(({ kind }) => kind === "torch")
      .map((torch) => ({ torch, gap: distance(torch.position, frame.viewer) }))
      .sort((a, b) => a.gap - b.gap)
      .slice(0, FLAME_COUNT);
    this.shine(
      near.map(({ torch }) => torch),
      frame,
    );
    this.flames.object.visible = near.length > 0;
    if (near.length) this.burn(near, frame);
  }
  /**
   * The nearest torches get the lights with shadows. While such a light changes its
   * torch, a light without shadows fills the gap, so that no torch goes dark.
   */
  private shine(near: Structure[], frame: TorchFrame) {
    const { shadowTorches, plainTorches } = this.lights;
    this.serve(shadowTorches, near, { ...frame, share: () => 1 });
    const missing = (torch: Structure) => 1 - this.glowOf(torch, shadowTorches);
    this.serve(
      plainTorches,
      near.filter((torch) => missing(torch) > 0),
      { ...frame, share: missing },
    );
  }
  private glowOf({ id }: Structure, lights: FlameLight[]) {
    const lamp = lights
      .map((light) => this.lampOf(light))
      .find(({ torch }) => torch?.id === id);
    return lamp?.glow ?? 0;
  }
  private lampOf(light: FlameLight): Lamp {
    const known = this.lamps.get(light);
    if (known) return known;
    const lamp: Lamp = { torch: null, glow: 0 };
    this.lamps.set(light, lamp);
    return lamp;
  }
  private serve(
    lights: FlameLight[],
    near: Structure[],
    { time, dt, share }: TorchFrame & { share: (torch: Structure) => number },
  ) {
    const wanted = near.slice(0, lights.length);
    lights.forEach((light, i) => {
      const lamp = this.lampOf(light);
      const torch = wanted.find(({ id }) => id === lamp.torch?.id);
      const goal = torch ? share(torch) : 0;
      const step = dt / FADE_SECONDS;
      lamp.glow += THREE.MathUtils.clamp(goal - lamp.glow, -step, step);
      if (!lamp.glow && !torch) this.changeTorch(light, lights, wanted);
      const flicker =
        1 + 0.12 * Math.sin(time * 13.7 + i * 2) * Math.sin(time * 5.1 + i);
      light.shine(
        LIGHT_POWER * lamp.glow * flicker,
        CONFIG.structures.torchLightRadius,
      );
    });
  }
  private changeTorch(
    light: FlameLight,
    lights: FlameLight[],
    wanted: Structure[],
  ) {
    const served = lights.map((other) => this.lampOf(other).torch?.id);
    const next = wanted.find(({ id }) => !served.includes(id));
    this.lampOf(light).torch = next ?? null;
    if (!next) return;
    const { x, z } = next.position;
    light.moveTo(x, this.ground(next.position) + TORCH_HEIGHT + 0.35, z);
    light.hasNewPlace();
  }
  private burn(
    near: { torch: Structure; gap: number }[],
    { time, fogOnFlame }: TorchFrame,
  ) {
    const { positions, looks } = this.flames;
    for (let flame = 0; flame < FLAME_COUNT; flame++) {
      const source = near[flame];
      const foot = source
        ? this.ground(source.torch.position) + TORCH_HEIGHT
        : HIDDEN_HEIGHT;
      const { x, z } = source?.torch.position ?? { x: 0, z: 0 };
      const clearness = source ? 1 - fogOnFlame(source.gap) : 0;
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
