import {
  MAX_HP,
  PLAYER_SPEED,
  RUN_SPEED,
  SOUND_DISTANCE,
  SPRINT_RECOVERY_STAMINA,
} from "../domain/constants";
import { distance, polar } from "../domain/math";
import { stormStrength } from "../domain/weather";
import type { Simulation } from "../domain/simulation";
import { isAnimal } from "../domain/players";
import type {
  Enemy,
  EnemyCue,
  EnemyKind,
  SwingResult,
  Vec2,
} from "../domain/types";
import { soundsFor } from "./cue-sounds";
import { Footfalls } from "./footfalls";
import { SoundBank, type Loop, type Shot } from "./sound-bank";
import type { LoopName } from "./sound-files";
const MASTER_VOLUME = 0.72;
const THREAT_DISTANCE = 45;
const STRIDE_METRES = 2.1;
/** Below this share of health the player hears the own heart. */
const WEAK_HEALTH = 0.35;
const HEART_VOLUME = 0.6;
/** The heart beats this much faster when the enemy is close. */
const HEART_RUSH = 0.35;
const BREATH_SECONDS = 1.35;
const WHOOSH_VOLUME = 0.55;
const STORM_VOLUME = 0.75;
/** More steps at once only make noise. */
const MOST_STEPS = 3;
/** Playback speed of the growls and mutters. */
const VOICE_RATES: Record<EnemyKind, number> = {
  wolf: 1.05,
  alpha: 0.85,
  bear: 0.62,
  human: 1.3,
  thrower: 1.45,
  brute: 0.85,
  chief: 1,
};
/** Heavy bodies make deeper steps. */
const HEAVY_KINDS = new Set<EnemyKind>(["bear", "brute"]);
const HUNTING_MODES = new Set<Enemy["mode"]>([
  "attack",
  "raid",
  "prowl",
  "track",
]);
export type AudioFrame = {
  isPlaying: boolean;
  /** Speed of the player in metres per second. */
  speed: number;
};
type Mixer = {
  context: AudioContext;
  master: GainNode;
  bank: SoundBank;
  loops: Record<LoopName, Loop>;
};
const between = (min: number, max: number) => min + Math.random() * (max - min);
export class ForestAudio {
  private context: AudioContext | null = null;
  private mixer: Mixer | null = null;
  private muted = false;
  private next = { growl: 0, breath: 0, twig: 0 };
  private readonly footfalls = new Footfalls();
  private walked = 0;
  private lastUpdate = 0;
  async start() {
    if (this.context) {
      await this.context.resume();
      return;
    }
    const context = new AudioContext();
    this.context = context;
    const limiter = new DynamicsCompressorNode(context, {
      threshold: -9,
      knee: 6,
      ratio: 14,
      attack: 0.002,
      release: 0.18,
    });
    const master = new GainNode(context, { gain: 0 });
    master.connect(limiter).connect(context.destination);
    await context.resume();
    const bank = new SoundBank(context, master);
    await bank.load();
    this.mixer = {
      context,
      master,
      bank,
      loops: {
        fire: bank.startLoop("fire", bank.createPanner({ x: 0, z: 0 }, 2)),
        day: bank.startLoop("day"),
        night: bank.startLoop("night"),
        dread: bank.startLoop("dread"),
        heart: bank.startLoop("heart"),
        storm: bank.startLoop("storm"),
      },
    };
    this.next.twig = context.currentTime + between(8, 20);
  }
  update(sim: Simulation, { isPlaying, speed }: AudioFrame) {
    if (!this.mixer) return;
    const { context, master } = this.mixer;
    const now = context.currentTime;
    const dt = Math.min(0.1, now - this.lastUpdate);
    this.lastUpdate = now;
    const volume = this.muted || !isPlaying ? 0 : MASTER_VOLUME;
    master.gain.setTargetAtTime(volume, now, 0.15);
    this.placeListener(sim);
    const hunter = this.nearestHunter(sim);
    const threat = hunter
      ? Math.max(0, 1 - this.gap(sim, hunter) / THREAT_DISTANCE)
      : 0;
    this.blendAmbience(sim, threat);
    this.beatHeart(sim, threat);
    if (!isPlaying) return;
    this.stepPlayer(speed, dt);
    this.stepEnemies(sim);
    if (hunter) this.growl(sim, hunter);
    this.breathe(sim);
    this.snapTwig(sim);
  }
  play(shot: Shot) {
    this.mixer?.bank.play(shot);
  }
  react(cue: EnemyCue) {
    for (const shot of soundsFor(cue)) this.play(shot);
  }
  private gap(sim: Simulation, enemy: Enemy) {
    return distance(enemy.position, sim.state.player.position);
  }
  private nearest(sim: Simulation, isRelevant: (enemy: Enemy) => boolean) {
    return sim.state.enemies
      .filter((enemy) => enemy.hp > 0 && isRelevant(enemy))
      .sort((a, b) => this.gap(sim, a) - this.gap(sim, b))[0];
  }
  private nearestHunter(sim: Simulation) {
    return this.nearest(sim, ({ mode }) => HUNTING_MODES.has(mode));
  }
  private placeListener(sim: Simulation) {
    const { listener } = this.mixer!.context;
    const { position, yaw } = sim.state.player;
    listener.positionX.value = position.x;
    listener.positionY.value = 1.65 + sim.state.player.altitude;
    listener.positionZ.value = position.z;
    listener.forwardX.value = Math.sin(yaw);
    listener.forwardY.value = 0;
    listener.forwardZ.value = Math.cos(yaw);
  }
  /** The forest falls silent when something hunts: silence is the first warning. */
  private blendAmbience(sim: Simulation, threat: number) {
    const { loops, context } = this.mixer!;
    const storm = stormStrength(sim.state);
    const hush = (1 - Math.min(1, threat * 1.8)) * (1 - 0.8 * storm);
    const fade = (name: LoopName, volume: number, seconds: number) =>
      loops[name].gain.gain.setTargetAtTime(
        volume,
        context.currentTime,
        seconds,
      );
    fade("fire", sim.state.fuel > 0 ? 0.7 : 0, 0.2);
    fade("day", sim.night ? 0 : 0.5 * hush, 0.9);
    fade("night", sim.night ? 0.25 + 0.35 * hush : 0, 0.9);
    fade("storm", STORM_VOLUME * storm, 0.9);
    fade("dread", threat * 0.55 + (sim.night && !sim.safe ? 0.14 : 0), 0.7);
  }
  private stepPlayer(speed: number, dt: number) {
    this.walked += speed * dt;
    if (this.walked < STRIDE_METRES * (speed > PLAYER_SPEED ? 1.35 : 0.8))
      return;
    this.walked = 0;
    this.mixer!.bank.play({
      name: "step",
      volume: 0.16 + 0.2 * (speed / RUN_SPEED),
      rate: 1.1,
      echo: true,
    });
  }
  /** Nobody hears steps of a body that stands still or climbs a ladder. */
  private stepEnemies(sim: Simulation) {
    const audible = sim.state.enemies
      .filter(
        (enemy) =>
          enemy.hp > 0 &&
          !enemy.altitude &&
          this.gap(sim, enemy) <= SOUND_DISTANCE,
      )
      .sort((a, b) => this.gap(sim, a) - this.gap(sim, b));
    for (const enemy of this.footfalls.listen(audible).slice(0, MOST_STEPS))
      this.mixer!.bank.play({
        name: "step",
        volume: 0.9,
        rate: HEAVY_KINDS.has(enemy.kind) ? 0.65 : 0.95,
        position: enemy.position,
        reach: 5,
        echo: true,
      });
  }
  private growl(sim: Simulation, hunter: Enemy) {
    const now = this.mixer!.context.currentTime;
    if (now < this.next.growl || this.gap(sim, hunter) > SOUND_DISTANCE) return;
    this.next.growl = now + between(2.6, 5.5);
    const isHuman = !isAnimal(hunter.kind);
    this.mixer!.bank.play({
      name: isHuman ? "mutter" : "growl",
      volume: isHuman ? 0.45 : 0.9,
      rate: VOICE_RATES[hunter.kind],
      position: hunter.position,
      reach: 6,
    });
  }
  private breathe(sim: Simulation) {
    const { stamina, exhausted } = sim.state.player;
    const now = this.mixer!.context.currentTime;
    const isWinded = exhausted || stamina < SPRINT_RECOVERY_STAMINA;
    if (!isWinded || now < this.next.breath) return;
    this.next.breath = now + BREATH_SECONDS;
    this.mixer!.bank.play({ name: "breath", volume: 0.38 });
  }
  private snapTwig(sim: Simulation) {
    const now = this.mixer!.context.currentTime;
    if (now < this.next.twig) return;
    this.next.twig = now + between(16, 45);
    if (!sim.night) return;
    this.mixer!.bank.play({
      name: "twig",
      volume: 0.8,
      position: this.behind(sim),
      reach: 7,
      echo: true,
    });
  }
  private behind({ state: { player } }: Simulation): Vec2 {
    const offset = polar(between(9, 20), player.yaw + Math.PI + between(-1, 1));
    return {
      x: player.position.x + offset.x,
      z: player.position.z + offset.z,
    };
  }
  /** The heart races when something hunts, and pounds when life runs out. */
  private beatHeart(sim: Simulation, threat: number) {
    const { loops, context } = this.mixer!;
    const { hp, condition } = sim.state.player;
    const weakness =
      condition === "out" ? 0 : Math.max(0, 1 - hp / (MAX_HP * WEAK_HEALTH));
    const { gain, rate } = loops.heart;
    const volume = HEART_VOLUME * Math.max(threat, weakness);
    gain.gain.setTargetAtTime(volume, context.currentTime, 0.4);
    rate.setTargetAtTime(1 + threat * HEART_RUSH, context.currentTime, 0.8);
  }
  /** @param loudness 1 for the own hand, less for friends further away. */
  swing(kind: SwingResult, loudness = 1) {
    if (!this.mixer || this.muted || loudness <= 0) return;
    const { context, master, bank } = this.mixer;
    if (context.state !== "running") return;
    bank.play({ name: "whoosh", volume: WHOOSH_VOLUME * loudness });
    if (kind === "air") return;
    const length = Math.floor(context.sampleRate * 0.26);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let filtered = 0;
    for (let i = 0; i < length; i++) {
      const t = i / context.sampleRate,
        noise = Math.random() * 2 - 1;
      filtered += (noise - filtered) * (kind === "wood" ? 0.21 : 0.08);
      const at = Math.max(0, t - 0.07);
      const impact =
        t < 0.07
          ? 0
          : (filtered * 0.85 +
              noise * 0.22 +
              Math.sin(at * Math.PI * 2 * 152) * 0.36) *
            Math.exp(-at * 31);
      data[i] = impact * loudness;
    }
    const source = new AudioBufferSourceNode(context, { buffer });
    source.connect(master);
    source.start();
  }
  toggle() {
    this.muted = !this.muted;
    return this.muted;
  }
}
