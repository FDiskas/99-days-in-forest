import * as THREE from "three";
import { BEHAVIOR } from "../../domain/enemies";
import type { Cue, Enemy, EnemyKind } from "../../domain/types";
import { forestMaterial } from "../materials";
import { rockGeometry } from "../terrain";
import { axeAsset } from "../assets";
import type { ActorFrame, EnemyActor } from "./actor";
import type { GroundHeight } from "./animal-actor";
import { HumanMotion, type HumanPose } from "./human-motion";
import { createHumanRig, WILD_OUTFIT, type Dye } from "./human-rig";
import { createAntlers, createSkullMask } from "./skull-mask";
const POSITION_SMOOTHING = 20;
const HEIGHT_SMOOTHING = 14;
const STRIKE_SECONDS = 0.45;
const STAGGER_SECONDS = 0.6;
const COLLAPSE_SECONDS = 0.75;
const { smoothstep } = THREE.MathUtils;
/** Turns the axe so that its edge leads the downward blow. */
export function mountAxe(grip: THREE.Group) {
  const axe = axeAsset();
  axe.rotation.set(1.35, 0, 0);
  axe.position.set(0, 0, 0.06);
  grip.add(axe);
  return axe;
}
type Look = {
  size: number;
  dye?: Dye;
  hasMask: boolean;
  /** Size of the antlers. Without it only some people wear them. */
  antlers?: number;
  /** Size of the axe. People without an axe throw stones. */
  axe?: number;
};
type HumanKind = "human" | "thrower" | "brute" | "chief";
const LOOKS: Record<HumanKind, Look> = {
  human: { size: 1, hasMask: true, axe: 1 },
  thrower: {
    size: 0.95,
    dye: { fur: "#6e6248", clothes: "#c9c2a8" },
    hasMask: false,
  },
  brute: {
    size: 1.3,
    dye: { fur: "#1d1916", clothes: "#8d7f78" },
    hasMask: true,
    axe: 1.35,
  },
  chief: {
    size: 1.14,
    dye: { fur: "#e4ddcf", clothes: "#b98a7c" },
    hasMask: true,
    antlers: 1.6,
    axe: 1.2,
  },
};
const lookOf = (kind: EnemyKind) => LOOKS[kind as HumanKind];
const STONE_SIZE = 0.09;
let stoneInHand: THREE.Mesh | undefined;
function createStone() {
  stoneInHand ??= new THREE.Mesh(
    rockGeometry(STONE_SIZE, 1),
    forestMaterial({ color: "#8f8d84", roughness: 0.95 }),
  );
  return stoneInHand.clone();
}
export class HumanActor implements EnemyActor {
  private readonly rig;
  private readonly motion: HumanMotion;
  private sinceStrike = Infinity;
  private sinceStagger = Infinity;
  private speed = 0;
  private altitude: number;
  private readonly stone: THREE.Object3D | null = null;
  constructor(
    enemy: Enemy,
    private readonly ground: GroundHeight,
  ) {
    const { size, dye, hasMask, antlers, axe } = lookOf(enemy.kind);
    this.rig = createHumanRig(WILD_OUTFIT, dye);
    this.altitude = enemy.altitude;
    const individual = Number(enemy.id.slice(1));
    this.motion = new HumanMotion(this.rig, individual * 1.7);
    const { head } = this.rig.joints;
    if (hasMask) head.add(createSkullMask());
    if (antlers ?? (hasMask && individual % 2)) {
      const crown = createAntlers();
      crown.scale.setScalar(antlers ?? 1);
      // Larger antlers must still grow out of the top of the skull.
      crown.position.y = (1 - (antlers ?? 1)) * 0.19;
      head.add(crown);
    }
    if (axe) mountAxe(this.rig.grip).scale.setScalar(axe);
    else this.rig.grip.add((this.stone = createStone()));
    this.object.scale.setScalar(size * (1 + (individual % 3) * 0.045));
    this.object.position.set(enemy.position.x, 0, enemy.position.z);
    this.object.rotation.y = enemy.heading;
  }
  get object() {
    return this.rig.group;
  }
  sync(enemy: Enemy, { dt }: ActorFrame) {
    this.sinceStrike += dt;
    this.sinceStagger += dt;
    if (dt > 0 && enemy.hp > 0) this.followBody(enemy, dt);
    const { position } = this.object;
    this.altitude +=
      (enemy.altitude - this.altitude) * (1 - Math.exp(-HEIGHT_SMOOTHING * dt));
    position.y = this.ground(position.x, position.z) + this.altitude;
    this.motion.update(this.poseFor(enemy), dt);
    if (this.stone) this.stone.visible = enemy.phase !== "recover";
  }
  private followBody({ position: target, heading }: Enemy, dt: number) {
    const { position, rotation } = this.object;
    const blend = 1 - Math.exp(-POSITION_SMOOTHING * dt);
    const dx = (target.x - position.x) * blend,
      dz = (target.z - position.z) * blend;
    position.x += dx;
    position.z += dz;
    this.speed += (Math.hypot(dx, dz) / dt - this.speed) * blend;
    const turn = Math.atan2(
      Math.sin(heading - rotation.y),
      Math.cos(heading - rotation.y),
    );
    rotation.y += turn * (1 - Math.exp(-9 * dt));
  }
  private poseFor(enemy: Enemy): HumanPose {
    const isAlive = enemy.hp > 0;
    const { windupSeconds } = BEHAVIOR[enemy.kind];
    return {
      speed: isAlive ? this.speed : 0,
      crouch: enemy.mode === "raid" ? 0.55 : 0.18,
      windup:
        isAlive && enemy.phase === "windup"
          ? 1 - enemy.phaseTime / windupSeconds
          : 0,
      strike: 1 - smoothstep(this.sinceStrike, 0.12, STRIKE_SECONDS),
      stagger: 1 - smoothstep(this.sinceStagger, 0.1, STAGGER_SECONDS),
      collapse: isAlive ? 0 : Math.min(1, enemy.deadTime / COLLAPSE_SECONDS),
    };
  }
  react({ kind }: Cue) {
    if (kind === "miss" || kind === "playerHurt") this.sinceStrike = 0;
    if (kind === "stagger" || kind === "death") this.sinceStagger = 0;
    if (kind === "wound") this.sinceStagger = STAGGER_SECONDS * 0.6;
  }
  dispose() {
    this.rig.dispose();
  }
}
