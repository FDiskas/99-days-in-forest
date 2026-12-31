import * as THREE from "three";
import { createAnimal, type Animal, type Quality } from "procedural-animals";
import { BEHAVIOR } from "../../domain/enemies";
import { angleDelta } from "../../domain/math";
import type { Cue, Enemy, EnemyKind } from "../../domain/types";
import type { ActorFrame, EnemyActor } from "./actor";
import { AnimalCoat } from "./animal-coat/dress";
type AnimalKind = Extract<EnemyKind, "wolf" | "alpha" | "bear">;
type Look = {
  species: "wolf" | "bear";
  variants: string[];
  eyeshine: string;
  eyeGap: number;
  /** Seconds from the start of the library's attack to its bite or swat. */
  hitAt: number;
  /** Height of the jump at the player's throat, in metres. */
  leapHeight: number;
  /** These animals are larger than life. */
  size: number;
};
type Motion = {
  cfg: { turnRate: number };
  heading: number;
  yawRate: number;
  crab: number;
};
const LOOKS: Record<AnimalKind, Look> = {
  wolf: {
    species: "wolf",
    variants: ["grey"],
    size: 1.2,
    eyeshine: "#dff0a0",
    eyeGap: 0.038,
    hitAt: 0.5,
    leapHeight: 0.42,
  },
  alpha: {
    species: "wolf",
    variants: ["black"],
    size: 1.38,
    eyeshine: "#ff7038",
    eyeGap: 0.044,
    hitAt: 0.5,
    leapHeight: 0.42,
  },
  bear: {
    species: "bear",
    variants: ["eurasian"],
    size: 1.4,
    eyeshine: "#ffb45c",
    eyeGap: 0.049,
    hitAt: 1.25,
    leapHeight: 0,
  },
};
/** The jump as shares of the wind-up. The bite lands at 1. */
const LEAP_START = 0.45;
const LEAP_END = 1.5;
const POSITION_SMOOTHING = 20;
/** A body that follows the rules may turn this much faster than the library's limit. */
const FOLLOW_TURN_FACTOR = 1.8;
const TURN_RESERVE = 1.3;
const FUR_BY_DISTANCE: { upTo: number; quality: Quality }[] = [
  { upTo: 9, quality: "medium" },
  { upTo: 24, quality: "low" },
  { upTo: Infinity, quality: "crowd" },
];
const REDUCED_MOTION_DISTANCE = 25;
export type GroundHeight = (x: number, z: number) => number;
let glowTexture: THREE.Texture | undefined;
function eyeGlowTexture() {
  if (glowTexture) return glowTexture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d")!;
  const glow = context.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, "#fff");
  glow.addColorStop(0.3, "#ffffffc0");
  glow.addColorStop(1, "#fff0");
  context.fillStyle = glow;
  context.fillRect(0, 0, 32, 32);
  return (glowTexture = new THREE.CanvasTexture(canvas));
}
/** Animal eyes reflect the last bit of light, so they show before the body does. */
function createEyeshine({ eyeshine, eyeGap }: Look) {
  const material = new THREE.SpriteMaterial({
    map: eyeGlowTexture(),
    color: eyeshine,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const eyes = [-1, 1].map((side) => {
    const eye = new THREE.Sprite(material);
    eye.position.set(side * eyeGap, 0, 0.035);
    return eye;
  });
  return { material, eyes };
}
const buildOptions = (kind: AnimalKind, individual: number) => ({
  seed: 3,
  quality: "medium" as const,
  variant: LOOKS[kind].variants[individual % LOOKS[kind].variants.length]!,
  sex: kind === "alpha" ? "male" : undefined,
});
/** Builds every body once in web workers, so that later copies appear at once. */
export async function prepareAnimals() {
  await Promise.all(
    (Object.keys(LOOKS) as AnimalKind[]).flatMap((kind) =>
      LOOKS[kind].variants.map(async (_, individual) => {
        const { species } = LOOKS[kind];
        const animal = await createAnimal(
          species,
          buildOptions(kind, individual),
        );
        animal.dispose();
      }),
    ),
  );
}
export class AnimalActor implements EnemyActor {
  private readonly shown: THREE.Vector3;
  /** The library works at life size, so its position and velocity are scaled down. */
  private readonly position = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly headPosition = new THREE.Vector3();
  private readonly toCamera = new THREE.Vector3();
  private readonly eyeshine: ReturnType<typeof createEyeshine>;
  private readonly coat: AnimalCoat;
  private fur: Quality = "medium";
  /** Direction of the drawn body. It follows the rules as quickly as the position. */
  private facing: number;
  private isDead = false;
  private sinceWindup = Infinity;
  private constructor(
    private readonly animal: Animal,
    private readonly look: Look,
    enemy: Enemy,
  ) {
    this.shown = new THREE.Vector3(enemy.position.x, 0, enemy.position.z);
    this.facing = enemy.heading;
    this.eyeshine = createEyeshine(look);
    this.coat = new AnimalCoat(animal, enemy.kind);
    animal.object.scale.setScalar(look.size);
    this.matchTurnSpeed(enemy.kind);
    animal.attachments.head!.add(...this.eyeshine.eyes);
  }
  /** The limit of the library must lie above the turn speed of the rules. */
  private matchTurnSpeed(kind: EnemyKind) {
    this.motion.cfg.turnRate =
      (BEHAVIOR[kind].turnSpeed * TURN_RESERVE) / FOLLOW_TURN_FACTOR;
  }
  /** The library does not describe its motion engine in its types. */
  private get motion() {
    return (this.animal as unknown as { motion: Motion }).motion;
  }
  /** Speed in metres per second, and the angle between body and course. */
  testMotion() {
    return {
      speed: this.velocity.length(),
      sideways: this.motion.crab,
      heading: this.animal.heading,
    };
  }
  static async create(enemy: Enemy, ground: GroundHeight) {
    const kind = enemy.kind as AnimalKind;
    const look = LOOKS[kind];
    const animal = await createAnimal(look.species, {
      ...buildOptions(kind, Number(enemy.id.slice(1))),
      ground: (x, z) => ground(x * look.size, z * look.size) / look.size,
      position: new THREE.Vector3(
        enemy.position.x,
        0,
        enemy.position.z,
      ).divideScalar(look.size),
      heading: enemy.heading,
    });
    return new AnimalActor(animal, look, enemy);
  }
  get object() {
    return this.animal.object;
  }
  sync(enemy: Enemy, frame: ActorFrame) {
    const { dt, camera } = frame;
    if (enemy.hp <= 0) this.die();
    if (dt > 0) this.followBody(enemy, dt);
    const distance = camera.position.distanceTo(this.shown);
    this.animal.setLod(distance > REDUCED_MOTION_DISTANCE ? 1 : 0);
    this.trimFur(distance);
    this.animal.update(dt);
    this.leap(enemy.kind, dt);
    this.shineEyes(frame, distance);
  }
  private followBody(enemy: Enemy, dt: number) {
    if (this.isDead) {
      this.animal.stop();
      return;
    }
    const before = this.shown.clone();
    const blend = 1 - Math.exp(-POSITION_SMOOTHING * dt);
    this.shown.x += (enemy.position.x - this.shown.x) * blend;
    this.shown.z += (enemy.position.z - this.shown.z) * blend;
    this.face(enemy.heading, blend, dt);
    const { size } = this.look;
    this.velocity
      .copy(this.shown)
      .sub(before)
      .divideScalar(dt * size);
    this.animal.follow(
      this.position.copy(this.shown).divideScalar(size),
      this.velocity,
      { heading: this.facing },
    );
  }
  /**
   * The library steers with a controller that swings far past a quick turn, and the
   * animal would run sideways. So it gets the finished heading and turn rate instead.
   */
  private face(heading: number, blend: number, dt: number) {
    const turned = angleDelta(heading, this.facing) * blend;
    this.motion.heading = this.facing;
    this.motion.yawRate = turned / dt;
    this.facing += turned;
  }
  /** Every layer of fur draws the whole body again, so far animals wear fewer. */
  private trimFur(distance: number) {
    const { quality } = FUR_BY_DISTANCE.find(({ upTo }) => distance < upTo)!;
    if (quality === this.fur) return;
    this.fur = quality;
    this.animal.setQuality(quality);
    this.coat.refresh();
  }
  private leap(kind: EnemyKind, dt: number) {
    this.sinceWindup += dt;
    const progress = this.sinceWindup / BEHAVIOR[kind].windupSeconds;
    const flight = (progress - LEAP_START) / (LEAP_END - LEAP_START);
    const isInAir = flight > 0 && flight < 1 && !this.isDead;
    this.object.position.y = isInAir
      ? Math.sin(flight * Math.PI) * this.look.leapHeight
      : 0;
  }
  private shineEyes({ camera, darkness }: ActorFrame, distance: number) {
    const { material, eyes } = this.eyeshine;
    const head = this.animal.attachments.head!;
    this.headPosition.setFromMatrixPosition(head.matrixWorld);
    this.toCamera.copy(camera.position).sub(this.headPosition).normalize();
    const { elements } = head.matrixWorld;
    const facing =
      (elements[8]! * this.toCamera.x +
        elements[9]! * this.toCamera.y +
        elements[10]! * this.toCamera.z) /
      this.look.size;
    material.opacity = this.isDead
      ? 0
      : darkness * THREE.MathUtils.smoothstep(facing, 0.15, 0.6);
    for (const eye of eyes) {
      eye.visible = material.opacity > 0.01;
      eye.scale.setScalar(0.035 + distance * 0.0032);
    }
  }
  react(cue: Cue) {
    if (this.isDead) return;
    if (cue.kind === "windup") {
      this.sinceWindup = 0;
      const { windupSeconds } = BEHAVIOR[cue.enemyKind];
      void this.animal.play("attack", {
        speed: this.look.hitAt / windupSeconds,
      });
    }
    if (cue.kind === "stagger") this.sinceWindup = Infinity;
    if (cue.kind === "stagger" || cue.kind === "wound")
      void this.animal.play("hit");
    if (cue.kind === "death") this.die();
  }
  private die() {
    if (this.isDead) return;
    this.isDead = true;
    this.animal.stop();
    void this.animal.play("death");
  }
  dispose() {
    this.eyeshine.material.dispose();
    this.coat.release();
    this.animal.dispose();
  }
}
