import * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";
import { angleTo, distance, heightAt, towards } from "../domain/math";
import { activePlayers, watchedFriend } from "../domain/players";
import type { Simulation } from "../domain/simulation";
import type { Cue, EnemyCue } from "../domain/types";
import { nightKind, stormStrength } from "../domain/weather";
import { Atmosphere } from "./atmosphere";
import { BLOOD, BurstView, LEAVES, WOOD_CHIPS } from "./burst";
import type { Sign } from "./actors/left-arm-signs";
import { CampfireView } from "./campfire";
import { CharactersView } from "./characters";
import { Composer } from "./composer";
import {
  cheaperThan,
  detailFor,
  DETAILS,
  type DetailName,
  type Quality,
} from "./detail";
import type { Landing } from "./falling-trees";
import { FlameLights } from "./flame-lights";
import { ForestView } from "./forest";
import { FirstPersonView } from "./first-person-view";
import { LandmarksView } from "./landmarks-view";
import { MissilesView } from "./missiles-view";
import { PlayerCamera } from "./player-camera";
import { PropsView } from "./props";
import { Rain } from "./rain";
import { SafeRing } from "./safe-ring";
import { bestPixelRatio, type GraphicsDevice } from "./renderer";
import { SkyView } from "./sky";
import { StructuresView } from "./structures/structures-view";
import type { Scatter } from "./scatter";
import { createTerrain } from "./terrain";
import { FALL_SECONDS } from "./tree-fall";
import { Undergrowth } from "./undergrowth";
const SHADOW_INTERVAL = { hardware: 1 / 30, software: 0.5 } as const;
const LOW_PIXEL_SCALE = 0.65;
const LEAST_PIXEL_SCALE = 0.58;
/** A slow computer loses the shadows of flames before the picture gets very coarse. */
const LEAST_SHARE_WITH_FLAME_SHADOWS = 0.8;
const QUALITY_NAMES: Record<Quality, string> = {
  auto: "Auto",
  low: "Greita",
  high: "Aukšta",
};
const NEXT_QUALITY: Record<Quality, Quality> = {
  auto: "low",
  low: "high",
  high: "auto",
};
/** Longer frames are pauses or loading and say nothing about the graphics card. */
const LONGEST_FAIR_FRAME = 0.1;
/** Blows of friends far away do not shake the camera. */
const SHAKE_DISTANCE = 7;
const HURT_SHAKE_PER_DAMAGE = 0.032;
/** A falling tree shakes the ground around its crown. */
const TREE_SHAKE = { distance: 16, strength: 0.34 } as const;
/** Chips jump out of the bark on the side of the player. */
const CHIP_PLACE = { reach: 0.4, height: 1 } as const;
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
  private readonly flames: FlameLights;
  private readonly view: PlayerCamera;
  private forest: ForestView;
  private fire: CampfireView;
  private props: PropsView;
  private structures: StructuresView;
  private characters: CharactersView;
  private readonly blood: BurstView;
  private readonly chips: BurstView;
  private readonly leaves: BurstView;
  private readonly landmarks: LandmarksView;
  private readonly missiles: MissilesView;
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
  private detail: DetailName;
  private nextQuality = 0;
  constructor(
    private readonly device: GraphicsDevice,
    private readonly sim: Simulation,
    private quality: Quality = "auto",
  ) {
    const { renderer, isSoftware } = device;
    this.renderer = renderer;
    this.maxPixelScale = this.pixelScale = bestPixelRatio(device);
    renderer.setPixelRatio(this.pixelScale);
    this.flames = new FlameLights(this.scene);
    this.atmosphere = new Atmosphere(
      this.scene,
      isSoftware ? 1024 : 2048,
      this.flames,
    );
    this.view = new PlayerCamera(sim);
    this.scene.add(this.view.camera);
    this.composer = new Composer(device, this.scene, this.view.camera);
    this.sky = new SkyView(this.scene);
    this.rocks = createTerrain(this.scene, sim).rocks;
    this.undergrowth = new Undergrowth(this.scene, sim);
    this.forest = new ForestView(this.scene, sim);
    this.fire = new CampfireView({
      scene: this.scene,
      sim,
      composer: this.composer,
      flames: this.flames,
      canSimulate: device.canSimulate,
    });
    this.props = new PropsView(this.scene, sim);
    this.structures = new StructuresView(this.scene, sim, this.flames);
    this.characters = new CharactersView(this.scene, sim);
    const ground = (x: number, z: number) => heightAt(x, z, sim.state.seed);
    this.blood = new BurstView(this.scene, ground, BLOOD);
    this.chips = new BurstView(this.scene, ground, WOOD_CHIPS);
    this.leaves = new BurstView(this.scene, ground, LEAVES);
    this.landmarks = new LandmarksView(this.scene, sim);
    this.missiles = new MissilesView(this.scene);
    this.hands = new FirstPersonView(this.view.camera, sim.state.player.look);
    this.ring = new SafeRing(sim.state.seed);
    this.scene.add(this.ring.object, this.rain.object);
    this.detail = detailFor(quality, device);
    this.applyDetail();
    this.undergrowth.sync();
    this.setPixelScale(this.usualPixelScale);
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
    this.landmarks.prepare();
    this.props.prepare();
    await this.composer.compile();
    this.atmosphere.refreshShadow();
    this.flames.prepareShadows();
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
    const night = nightKind(this.sim.state);
    this.atmosphere.update(elapsed, carrier.position, { storm, night });
    this.view.update(
      { ...carrier, speed, isAirborne, dt },
      this.atmosphere.viewDistanceFrom(camera.position) + 2,
    );
    this.sky.update(camera.position, this.atmosphere);
    const hasNews = this.clock >= this.nextSync;
    if (hasNews) {
      this.forest.sync(this.view.reach);
      this.rocks.sync(carrier.position, this.view.reach);
      this.undergrowth.sync();
      this.props.sync(this.clock, this.view.reach);
      this.structures.sync();
      this.landmarks.sync(this.view.reach);
      this.nextSync = this.clock + 0.12;
    }
    this.fire.update(this.renderer, {
      time: this.clock,
      dt,
      fogAtFire: this.atmosphere.fogOnFlame(camera.position.length()),
    });
    this.structures.update({
      time: this.clock,
      dt,
      viewer: carrier.position,
      fogOnFlame: (metres) => this.atmosphere.fogOnFlame(metres),
    });
    this.flames.update({
      viewer: camera.position,
      darkness: this.atmosphere.darkness,
      fogAfter: (metres) => this.atmosphere.fogAfter(metres),
      fogOnFlame: (metres) => this.atmosphere.fogOnFlame(metres),
    });
    this.characters.sync(
      { dt, camera, darkness: this.atmosphere.darkness },
      frame,
    );
    for (const landing of this.forest.fall(dt)) this.land(landing);
    for (const burst of [this.blood, this.chips, this.leaves]) burst.update(dt);
    this.missiles.sync(this.sim.state.missiles, this.clock);
    this.landmarks.update({
      time: this.clock,
      camera: camera.position,
      sight: camera.far,
      darkness: this.atmosphere.darkness,
      haze: this.atmosphere.haze,
    });
    this.hands.update(player, { dt, speed: isAirborne ? 0 : speed });
    if (hasNews) {
      const { shadowPools } = this.flames;
      this.forest.drawFlameShadows(shadowPools);
      this.rocks.drawFlameShadows(shadowPools);
    }
    const visibleSpace = this.view.frustum();
    this.forest.draw(visibleSpace);
    this.rocks.draw(visibleSpace);
    if (this.clock >= this.nextShadow) {
      this.refreshShadow();
      this.nextShadow =
        this.clock +
        SHADOW_INTERVAL[this.device.isSoftware ? "software" : "hardware"];
    }
    this.flames.castShadows(this.clock, visibleSpace, this.movers());
    this.composer.render();
  }
  /** Everybody whose shadow can move. */
  private movers() {
    const { state } = this.sim;
    return [...activePlayers(state), ...state.enemies].map(
      ({ position }) => position,
    );
  }
  private refreshShadow() {
    if (!DETAILS[this.detail].hasSunShadows) return;
    const litSpace = this.atmosphere.shadowFrustum();
    this.forest.drawSunShadows(litSpace);
    this.rocks.drawSunShadows(litSpace);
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
    switch (cue.kind) {
      case "swing":
        this.swing(cue);
        break;
      case "work":
        if (cue.work === "saw") this.structures.sawLog();
        break;
      case "fell":
        this.fell(cue);
        break;
      case "throw":
        if (cue.playerId) this.show(cue.playerId, "throw");
        break;
      case "gesture":
        this.show(cue.playerId, cue.gesture);
        break;
      default:
        this.reactToEnemy(cue);
    }
  }
  private show(playerId: string, sign: Sign) {
    if (playerId === this.sim.state.player.id) this.hands.show(sign);
    this.characters.show(playerId, sign);
  }
  private fell({ treeId, position, heading }: Extract<Cue, { kind: "fell" }>) {
    this.forest.fell(treeId, heading);
    this.props.hideNewWood(position, this.clock + FALL_SECONDS);
    // The standing tree must be gone in the next frame.
    this.nextSync = 0;
  }
  private land({ crown, size }: Landing) {
    this.leaves.burst({ position: crown, count: 36, spread: 2.4 * size });
    const away = distance(crown, this.sim.state.player.position);
    const share = 1 - away / TREE_SHAKE.distance;
    if (share > 0) this.view.shake(TREE_SHAKE.strength * share * size);
  }
  private reactToEnemy(cue: EnemyCue) {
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
        this.blood.burst({ position: cue.position, count: 14 });
        break;
      case "death":
        if (isNear) this.view.shake(0.35);
        this.blood.burst({ position: cue.position, count: 32 });
        break;
    }
  }
  private swing(cue: Extract<Cue, { kind: "swing" }>) {
    const { playerId, result, position, mark } = cue;
    if (result === "wood" && mark) {
      const { reach, height } = CHIP_PLACE;
      const place = towards(mark, angleTo(mark, position), reach);
      this.chips.burst({ position: place, count: 9, height });
    }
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
      detail: this.detail,
    };
  }
  get chosenQuality() {
    return this.quality;
  }
  get qualityName() {
    return QUALITY_NAMES[this.quality];
  }
  cycleQuality() {
    this.quality = NEXT_QUALITY[this.quality];
    this.samples = [];
    this.changeDetail(detailFor(this.quality, this.device));
    this.setPixelScale(this.usualPixelScale);
  }
  /** Shows the world as a small model, for example behind the pause menu. */
  setMiniature(isMiniature: boolean) {
    this.composer.setMiniature(isMiniature);
  }
  private get usualPixelScale() {
    return this.quality === "low"
      ? Math.min(LOW_PIXEL_SCALE, this.maxPixelScale)
      : this.maxPixelScale;
  }
  private changeDetail(name: DetailName) {
    if (name === this.detail) return;
    this.detail = name;
    this.applyDetail();
    // The next frame must already show the new shapes and shadows.
    this.nextSync = this.nextShadow = 0;
  }
  private applyDetail() {
    const detail = DETAILS[this.detail];
    this.flames.setDetail(detail);
    this.atmosphere.setShadows(detail.hasSunShadows);
    this.forest.setDetail(detail.trees);
    this.undergrowth.setDetail(detail.undergrowth);
    this.composer.setDetail(detail);
    this.fire.setDetail(detail.fire);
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
    if (mean > 1 / 42) this.drawLess();
    else if (mean < 1 / 58) this.drawMorePixels();
  }
  /** Takes pixels first and then details. Details do not come back during the game. */
  private drawLess() {
    const floor =
      this.detail === "finest"
        ? this.maxPixelScale * LEAST_SHARE_WITH_FLAME_SHADOWS
        : LEAST_PIXEL_SCALE;
    const cheaper = cheaperThan(this.detail);
    if (this.pixelScale > floor)
      this.setPixelScale(Math.max(floor, this.pixelScale - 0.12));
    else if (cheaper) this.changeDetail(cheaper);
  }
  private drawMorePixels() {
    const next = Math.min(this.maxPixelScale, this.pixelScale + 0.06);
    if (next - this.pixelScale > 0.015) this.setPixelScale(next);
  }
  dispose() {
    this.composer.dispose();
    this.flames.dispose();
    this.fire.dispose();
    this.characters.dispose();
    this.props.dispose();
    this.landmarks.dispose();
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
