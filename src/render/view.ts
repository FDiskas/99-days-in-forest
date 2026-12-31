import * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";
import { distance, heightAt } from "../domain/math";
import { watchedFriend } from "../domain/players";
import type { Simulation } from "../domain/simulation";
import type { Cue } from "../domain/types";
import { stormStrength } from "../domain/weather";
import { Atmosphere } from "./atmosphere";
import { BloodView } from "./blood";
import { CampfireView } from "./campfire";
import { CharactersView } from "./characters";
import { Composer } from "./composer";
import { ForestView } from "./forest";
import { FirstPersonView } from "./first-person-view";
import { PlayerCamera } from "./player-camera";
import { PropsView } from "./props";
import { Rain } from "./rain";
import { SafeRing } from "./safe-ring";
import { bestPixelRatio, type GraphicsDevice } from "./renderer";
import { SkyView } from "./sky";
import { StructuresView } from "./structures/structures-view";
import type { Scatter } from "./scatter";
import { createTerrain } from "./terrain";
import { Undergrowth } from "./undergrowth";
const SHADOW_INTERVAL = { hardware: 1 / 30, software: 0.5 } as const;
/** Longer frames are pauses or loading and say nothing about the graphics card. */
const LONGEST_FAIR_FRAME = 0.1;
/** Blows of friends far away do not shake the camera. */
const SHAKE_DISTANCE = 7;
const HURT_SHAKE_PER_DAMAGE = 0.032;
/** Passes of the render pipeline run once per animation frame of the browser. */
const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
export type ViewFrame = {
  dt: number;
  groundY: number;
  /** Speed of the player in metres per second. */
  speed: number;
  /** True in a jump and in a fall. */
  isAirborne: boolean;
};
export class GameView {
  readonly scene = new THREE.Scene();
  private readonly renderer: WebGPURenderer;
  private readonly composer: Composer;
  private readonly atmosphere: Atmosphere;
  private readonly view: PlayerCamera;
  private forest: ForestView;
  private fire: CampfireView;
  private props: PropsView;
  private structures: StructuresView;
  private characters: CharactersView;
  private blood: BloodView;
  private hands: FirstPersonView;
  private readonly ring: SafeRing;
  private readonly rain = new Rain();
  private clock = 0;
  private nextSync = 0;
  private nextShadow = 0;
  private sky: SkyView;
  private readonly rocks: Scatter;
  private undergrowth: Undergrowth;
  private pixelScale = 1;
  private maxPixelScale = 1;
  private samples: number[] = [];
  private quality: "auto" | "low" | "high" = "auto";
  private nextQuality = 0;
  constructor(
    private readonly device: GraphicsDevice,
    private readonly sim: Simulation,
  ) {
    const { renderer, isSoftware } = device;
    this.renderer = renderer;
    this.maxPixelScale = this.pixelScale = bestPixelRatio(device);
    renderer.setPixelRatio(this.pixelScale);
    this.atmosphere = new Atmosphere(this.scene, isSoftware ? 1024 : 2048);
    this.view = new PlayerCamera(sim);
    this.scene.add(this.view.camera);
    this.composer = new Composer(device, this.scene, this.view.camera);
    this.sky = new SkyView(this.scene);
    this.rocks = createTerrain(this.scene, sim).rocks;
    this.undergrowth = new Undergrowth(this.scene, sim, isSoftware);
    this.undergrowth.sync();
    this.forest = new ForestView(this.scene, sim);
    this.fire = new CampfireView({
      scene: this.scene,
      sim,
      composer: this.composer,
      canSimulate: device.canSimulate,
    });
    if (isSoftware) this.fire.setDetail("coarse");
    this.props = new PropsView(this.scene, sim);
    this.structures = new StructuresView(this.scene, sim);
    this.characters = new CharactersView(this.scene, sim);
    this.blood = new BloodView(this.scene, (x, z) =>
      heightAt(x, z, sim.state.seed),
    );
    this.hands = new FirstPersonView(this.view.camera, sim.state.player.look);
    this.ring = new SafeRing(sim.state.seed);
    this.scene.add(this.ring.object, this.rain.object);
    this.resize();
  }
  resize() {
    const width =
        this.renderer.domElement.parentElement?.clientWidth || innerWidth,
      height =
        this.renderer.domElement.parentElement?.clientHeight || innerHeight;
    this.renderer.setSize(width, height);
    this.view.resize(width / height);
  }
  /** Prepares the graphics of every creature, so that none stutters into view. */
  async warmUp() {
    await this.characters.prepare();
    this.fire.warmUp(this.renderer);
    this.structures.prepare();
    this.props.prepare();
    await this.composer.compile();
    this.atmosphere.refreshShadow();
    this.composer.render();
    await nextFrame();
    this.characters.hideModels();
    this.structures.hideModels();
    this.props.hideModels();
  }
  render(frame: ViewFrame) {
    const { dt, speed, isAirborne } = frame;
    const { player, elapsed } = this.sim.state;
    const { camera } = this.view;
    this.clock += dt;
    this.adjustQuality(dt);
    this.characters.moveCompanions(dt);
    const storm = stormStrength(this.sim.state);
    this.forest.blow(dt, storm);
    this.rain.update(storm, this.clock);
    this.ring.update(this.sim.radius, this.clock);
    const carrier = this.carrier(frame);
    this.atmosphere.update(elapsed, carrier.position, storm);
    this.view.update(
      { ...carrier, speed, isAirborne, dt },
      this.atmosphere.viewDistance + 2,
    );
    this.sky.update(camera.position, this.atmosphere);
    if (this.clock >= this.nextSync) {
      this.forest.sync();
      this.rocks.sync(carrier.position, this.view.reach);
      this.undergrowth.sync();
      this.props.sync(this.clock, this.view.reach);
      this.structures.sync();
      this.nextSync = this.clock + 0.12;
    }
    this.fire.update(this.renderer, {
      time: this.clock,
      dt,
      fogAtFire: this.atmosphere.fogAfter(camera.position.length()),
    });
    this.structures.update({
      time: this.clock,
      dt,
      viewer: carrier.position,
      fogAfter: (metres) => this.atmosphere.fogAfter(metres),
    });
    this.characters.sync(
      { dt, camera, darkness: this.atmosphere.darkness },
      frame,
    );
    this.blood.update(dt);
    this.hands.update(player, { dt, speed: isAirborne ? 0 : speed });
    const visibleSpace = this.view.frustum();
    this.forest.draw(visibleSpace);
    this.rocks.draw(visibleSpace);
    if (this.clock >= this.nextShadow) {
      this.refreshShadow();
      this.nextShadow =
        this.clock +
        SHADOW_INTERVAL[this.device.isSoftware ? "software" : "hardware"];
    }
    this.composer.render();
  }
  private refreshShadow() {
    const litSpace = this.atmosphere.shadowFrustum();
    this.forest.drawShadows(litSpace);
    this.rocks.drawShadows(litSpace);
    this.atmosphere.refreshShadow();
  }
  /**
   * Who carries the camera. A watched friend must be taken from the drawn body:
   * the position in the world jumps with every network message.
   */
  private carrier({ groundY }: ViewFrame) {
    const { state } = this.sim;
    const friend = watchedFriend(state);
    const place = friend && this.characters.companionPlace(friend.id);
    return place
      ? { position: place, groundY: place.y }
      : { position: state.player.position, groundY };
  }
  react(cue: Cue) {
    if (cue.kind === "swing") {
      this.swing(cue);
      return;
    }
    if (cue.kind === "work") {
      if (cue.work === "saw") this.structures.sawLog();
      return;
    }
    this.characters.react(cue);
    const { player } = this.sim.state;
    const isNear = distance(cue.position, player.position) < SHAKE_DISTANCE;
    switch (cue.kind) {
      case "playerHurt":
        if (cue.playerId === player.id)
          this.view.shake(0.3 + cue.damage * HURT_SHAKE_PER_DAMAGE);
        break;
      case "wound":
      case "stagger":
        if (isNear) this.view.shake(0.22);
        this.blood.burst(cue.position, 14);
        break;
      case "death":
        if (isNear) this.view.shake(0.35);
        this.blood.burst(cue.position, 32);
        break;
    }
  }
  private swing({ playerId, result }: Extract<Cue, { kind: "swing" }>) {
    if (playerId === this.sim.state.player.id) this.hands.swing(result);
    this.characters.swing(playerId, result);
  }
  toolPose() {
    return this.hands.toolPose();
  }
  animalMotion() {
    return this.characters.testAnimalMotion();
  }
  lootKinds() {
    const kinds: string[] = [];
    this.scene.traverse((o) => {
      if (o.userData.lootKind) kinds.push(String(o.userData.lootKind));
    });
    return kinds;
  }
  stats() {
    const { drawCalls, triangles } = this.renderer.info.render;
    return {
      adapter: this.device.adapter,
      pixelRatio: this.renderer.getPixelRatio(),
      calls: drawCalls,
      triangles,
      quality: this.quality,
    };
  }
  cycleQuality() {
    this.quality =
      this.quality === "auto"
        ? "low"
        : this.quality === "low"
          ? "high"
          : "auto";
    this.setPixelScale(
      this.quality === "low"
        ? Math.min(0.65, this.maxPixelScale)
        : this.maxPixelScale,
    );
    const detail = this.quality === "low" ? "coarse" : "fine";
    this.atmosphere.setShadows(detail === "fine");
    this.composer.setDetail(detail);
    this.fire.setDetail(detail);
    return this.quality === "auto"
      ? "Auto"
      : this.quality === "low"
        ? "Greita"
        : "Aukšta";
  }
  private setPixelScale(scale: number) {
    this.pixelScale = scale;
    this.renderer.setPixelRatio(scale);
    this.resize();
  }
  private adjustQuality(dt: number) {
    if (this.quality !== "auto" || this.device.isSoftware) return;
    if (!dt || dt > LONGEST_FAIR_FRAME) return;
    this.samples.push(dt);
    if (this.clock < this.nextQuality || this.samples.length < 45) return;
    this.nextQuality = this.clock + 3;
    const mean = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    this.samples = [];
    const next =
      mean > 1 / 42
        ? Math.max(0.58, this.pixelScale - 0.12)
        : mean < 1 / 58
          ? Math.min(this.maxPixelScale, this.pixelScale + 0.06)
          : this.pixelScale;
    if (Math.abs(next - this.pixelScale) > 0.015) this.setPixelScale(next);
  }
  dispose() {
    this.composer.dispose();
    this.fire.dispose();
    this.characters.dispose();
    this.props.dispose();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
        object.geometry.dispose();
        const mats = Array.isArray(object.material)
          ? object.material
          : [object.material];
        for (const material of mats) material.dispose();
      }
    });
  }
}
