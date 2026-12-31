import * as THREE from "three";
import { color, float, sin, uniform, uv, vec4 } from "three/tsl";
import { MeshBasicNodeMaterial, type WebGPURenderer } from "three/webgpu";
import { FUEL_SECONDS } from "../domain/constants";
import { polar, rng } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import { pbr } from "./assets";
import type { Composer } from "./composer";
import type { Fineness } from "./detail";
import { FireFluid } from "./fire/fluid";
import { createSmoothNoise } from "./fire/noise-texture";
import { AirStirrers } from "./fire/stirrers";
import { FireVolume, noiseFire, simulatedFire } from "./fire/volume";
import type { FlameLights } from "./flame-lights";
import { forestMaterial } from "./materials";
import { SpriteCloud } from "./sprite-cloud";
import { rockGeometry } from "./terrain";
const SPARK_COUNT = 40;
const SPARK_HEIGHT = 3.4;
const SPARK_SIZE = 0.03;
const SMOKE_COUNT = 14;
/** The simulated smoke ends here. Soft sprites carry it on above the trees. */
const SMOKE_START = 3.1;
const SMOKE_HEIGHT = 6;
/** The light reaches a little past the safe zone: where it ends, safety ends. */
const LIGHT_REACH = 1.45;
const LIGHT_HEIGHT = 1.5;
const LIGHT_SWAY = 0.09;
const WEAKEST_FIRE = 0.62;
const STRONGEST_FIRE = 1.7;
/** After the last log the smoke needs this time to clear. */
const SMOKE_LINGER_SECONDS = 12;
const WARM_UP_FRAMES = 100;
/** Fire shines through fog, so fog hides only a part of it. */
const FOG_ON_FIRE = 0.6;
const { clamp, inverseLerp } = THREE.MathUtils;
type Rising = { age: number; x: number; z: number; speed: number };
export type CampfireFrame = {
  time: number;
  dt: number;
  /** 0 in clear air, 1 when fog hides everything at the fire. */
  fogAtFire: number;
};
type Stage = {
  scene: THREE.Scene;
  sim: Simulation;
  composer: Composer;
  flames: FlameLights;
  canSimulate: boolean;
};
export class CampfireView {
  private readonly sim: Simulation;
  private readonly random = rng(365);
  private readonly sparks = this.risingParticles(SPARK_COUNT);
  private readonly smokePuffs = this.risingParticles(SMOKE_COUNT);
  private readonly sparkCloud = new SpriteCloud(
    SPARK_COUNT,
    (material, { look, softness }) => {
      material.colorNode = vec4(
        color("#ff7a1e").mul(look.x).mul(softness.pow(2)).mul(9),
        1,
      );
      material.scaleNode = float(SPARK_SIZE);
      material.blending = THREE.AdditiveBlending;
      material.fog = false;
    },
  );
  private readonly smokeCloud = new SpriteCloud(
    SMOKE_COUNT,
    (material, { look, softness }) => {
      material.colorNode = vec4(
        color("#4c4a48").mul(0.6),
        look.x.mul(softness),
      );
      material.scaleNode = look.y;
    },
  );
  private readonly light;
  private readonly emberBed: THREE.Mesh;
  private readonly emberGlow = uniform(0);
  private readonly stirrers = new AirStirrers();
  private readonly fluid: FireFluid | null;
  private readonly noise = createSmoothNoise();
  private readonly volume: FireVolume;
  private readonly heat = uniform(0);
  private readonly time = uniform(0);
  private readonly haze = uniform(0);
  private sinceBurning = Infinity;
  constructor({ scene, sim, composer, flames, canSimulate }: Stage) {
    this.sim = sim;
    this.light = flames.hearth;
    this.fluid = canSimulate ? new FireFluid(this.heat) : null;
    this.volume = new FireVolume({
      source: this.fluid
        ? simulatedFire(this.fluid)
        : noiseFire({
            strength: this.heat,
            time: this.time,
            noise: this.noise,
          }),
      sceneViewZ: composer.forestViewZ,
      haze: this.haze,
    });
    composer.fireScene.add(this.volume.mesh);
    this.buildHearth(scene);
    this.emberBed = this.createEmbers();
    scene.add(this.emberBed, this.sparkCloud.object, this.smokeCloud.object);
  }
  setDetail(detail: Fineness) {
    this.volume.setDetail(detail);
  }
  /** Lets the flames grow, so that the first picture already shows a full fire. */
  warmUp(renderer: WebGPURenderer) {
    this.heat.value = this.heatOfFuel();
    if (!this.heat.value) return;
    for (let i = 0; i < WARM_UP_FRAMES; i++) this.fluid?.step(renderer);
  }
  update(renderer: WebGPURenderer, frame: CampfireFrame) {
    const { time, dt, fogAtFire } = frame;
    const isBurning = this.sim.state.fuel > 0;
    this.sinceBurning = isBurning ? 0 : this.sinceBurning + dt;
    this.heat.value = this.heatOfFuel();
    this.time.value = time;
    this.haze.value = fogAtFire * FOG_ON_FIRE;
    const isSmoking = this.sinceBurning < SMOKE_LINGER_SECONDS;
    this.volume.mesh.visible = this.fluid ? isSmoking : isBurning;
    if (this.volume.mesh.visible)
      this.fluid?.update(renderer, dt, this.stirrers.track(this.sim, dt));
    this.emberBed.visible = isBurning;
    this.sparkCloud.object.visible = isBurning;
    this.smokeCloud.object.visible = isSmoking;
    this.shine(time, isBurning);
    this.raiseSparks(dt);
    this.raiseSmoke(time, dt, isBurning);
  }
  dispose() {
    this.fluid?.dispose();
    this.noise.dispose();
    this.volume.dispose();
  }
  /** 0 without fuel. A weak fire starts at 0.25 and a full store of wood gives 1. */
  private heatOfFuel() {
    const { fuel } = this.sim.state;
    if (fuel <= 0) return 0;
    const share = inverseLerp(WEAKEST_FIRE, STRONGEST_FIRE, this.strength());
    return 0.25 + 0.75 * share;
  }
  private strength() {
    const logs = this.sim.state.fuel / FUEL_SECONDS.log;
    return clamp(
      WEAKEST_FIRE + Math.sqrt(logs) * 0.2,
      WEAKEST_FIRE,
      STRONGEST_FIRE,
    );
  }
  /** A light that is switched off by visibility would recompile every material. */
  private shine(time: number, isBurning: boolean) {
    const flicker =
      1 +
      0.07 * Math.sin(time * 11.3) * Math.sin(time * 4.7) +
      0.06 * Math.sin(time * 23.1 + Math.sin(time * 6.1) * 2);
    this.light.shine(
      isBurning ? (26 + 22 * this.strength()) * flicker : 0,
      this.sim.radius * LIGHT_REACH,
    );
    this.light.moveTo(
      Math.sin(time * 5.3) * LIGHT_SWAY,
      LIGHT_HEIGHT + Math.sin(time * 7.9) * LIGHT_SWAY,
      Math.sin(time * 6.1 + 2) * LIGHT_SWAY,
    );
    this.emberGlow.value = flicker;
  }
  private risingParticles(count: number): Rising[] {
    return Array.from({ length: count }, (_, i) => ({
      age: i / count,
      x: this.random() - 0.5,
      z: this.random() - 0.5,
      speed: 0.6 + this.random(),
    }));
  }
  private buildHearth(scene: THREE.Scene) {
    const stone = forestMaterial({
      ...pbr("stone"),
      color: "#8d8980",
      roughness: 0.92,
    });
    const charred = forestMaterial({
      ...pbr("bark"),
      color: "#4b4038",
      roughness: 1,
    });
    for (let i = 0; i < 13; i++) {
      const p = polar(1.12, (i / 13) * Math.PI * 2);
      const rock = new THREE.Mesh(rockGeometry(0.31, 3), stone);
      rock.position.set(p.x, 0.17, p.z);
      rock.scale.set(0.9 + this.random() * 0.4, 0.65 + this.random() * 0.4, 1);
      rock.rotation.set(this.random(), this.random() * 6, this.random());
      rock.castShadow = rock.receiveShadow = true;
      scene.add(rock);
    }
    for (let i = 0; i < 5; i++) {
      const log = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.13, 1.6, 16, 3),
        charred,
      );
      log.rotation.set(0, (i * Math.PI) / 5, Math.PI / 2);
      log.position.y = 0.14 + i * 0.045;
      log.castShadow = log.receiveShadow = true;
      scene.add(log);
    }
  }
  private createEmbers() {
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const softness = uv().sub(0.5).length().mul(2).oneMinus().saturate();
    const cracks = sin(uv().x.mul(61))
      .mul(sin(uv().y.mul(53)))
      .mul(0.3)
      .add(0.7);
    material.colorNode = vec4(
      color("#c8400c").mul(0.4).mul(softness).mul(cracks).mul(this.emberGlow),
      1,
    );
    const bed = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 2.1).rotateX(-Math.PI / 2),
      material,
    );
    bed.position.y = 0.13;
    return bed;
  }
  private advance(particle: Rising, dt: number) {
    particle.age += dt * particle.speed;
    if (particle.age <= 1) return;
    particle.age = 0;
    particle.x = this.random() - 0.5;
    particle.z = this.random() - 0.5;
  }
  private raiseSparks(dt: number) {
    const { positions, looks } = this.sparkCloud;
    const strength = this.strength();
    this.sparks.forEach((spark, i) => {
      this.advance(spark, dt * 0.5);
      const spread = 0.6 + spark.age * 1.5;
      positions.setXYZ(
        i,
        spark.x * spread + Math.sin(spark.age * 9 + i) * 0.12,
        0.4 + spark.age * SPARK_HEIGHT * strength,
        spark.z * spread,
      );
      looks.setX(i, (1 - spark.age) ** 2);
    });
    this.sparkCloud.upload();
  }
  private raiseSmoke(time: number, dt: number, isBurning: boolean) {
    const { positions, looks } = this.smokeCloud;
    const fading = isBurning
      ? 1
      : Math.max(0, 1 - this.sinceBurning / SMOKE_LINGER_SECONDS);
    this.smokePuffs.forEach((puff, i) => {
      this.advance(puff, dt * 0.13);
      positions.setXYZ(
        i,
        puff.x * 0.5 + puff.age * (1.1 + Math.sin(time * 0.3 + i) * 0.4),
        SMOKE_START + puff.age * SMOKE_HEIGHT,
        puff.z * 0.5 + puff.age * 0.7,
      );
      looks.setXY(
        i,
        Math.sin(puff.age * Math.PI) * 0.16 * fading,
        (1 + puff.age * 2.6) * this.strength(),
      );
    });
    this.smokeCloud.upload();
  }
}
