import * as THREE from "three";
import { BEHAVIOR } from "../../domain/enemies";
import type { Cue, Enemy } from "../../domain/types";
import { axeAsset } from "../assets";
import type { ActorFrame, EnemyActor } from "./actor";
import type { GroundHeight } from "./animal-actor";
import { HumanMotion, type HumanPose } from "./human-motion";
import { createHumanRig, WILD_OUTFIT } from "./human-rig";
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
export class HumanActor implements EnemyActor {
  private readonly rig = createHumanRig(WILD_OUTFIT);
  private readonly motion: HumanMotion;
  private sinceStrike = Infinity;
  private sinceStagger = Infinity;
  private speed = 0;
  private altitude: number;
  constructor(
    enemy: Enemy,
    private readonly ground: GroundHeight,
  ) {
    this.altitude = enemy.altitude;
    const individual = Number(enemy.id.slice(1));
    this.motion = new HumanMotion(this.rig, individual * 1.7);
    this.rig.joints.head.add(createSkullMask());
    if (individual % 2) this.rig.joints.head.add(createAntlers());
    mountAxe(this.rig.grip);
    this.object.scale.setScalar(1 + (individual % 3) * 0.045);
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
    const { windupSeconds } = BEHAVIOR.human;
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
