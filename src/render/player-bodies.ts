import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { angleDelta } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import type { Player } from "../domain/types";
import type { GroundHeight } from "./actors/animal-actor";
import { HumanMotion } from "./actors/human-motion";
import { createHumanRig, PLAYER_OUTFIT, type Outfit } from "./actors/human-rig";
import { ToolSet } from "./held-tool";
import { forestMaterial } from "./materials";
import { NameTag } from "./name-tag";
import { SmoothFollow } from "./smooth-follow";
const SWING_SECONDS = 0.45;
const COLLAPSE_SECONDS = 0.6;
const TURN_SMOOTHING = 12;
const HEIGHT_SMOOTHING = 14;
/** Tilts a tool out of the bent forearm until it stands upright. */
const GRIP_TILT = 1.35;
/** Friends wear other coats, so that everyone can tell who is who. */
const COMPANION_OUTFITS: Outfit[] = ["#7a3b2e", "#31506b", "#8a6a2c"].map(
  (coat) => ({ ...PLAYER_OUTFIT, coat, sleeves: coat }),
);
const { smoothstep, clamp } = THREE.MathUtils;
export type PlayerFrame = { groundY: number; speed: number; dt: number };
type BodyFrame = { speed: number; collapse: number; dt: number };
/** A person with a backpack and the three tools. */
class Survivor {
  private readonly rig;
  private readonly motion;
  private readonly tools = new ToolSet();
  private sinceSwing = Infinity;
  constructor(outfit: Outfit) {
    this.rig = createHumanRig(outfit);
    this.motion = new HumanMotion(this.rig, 0);
    // Half a turn around the handle points the blade away from the face.
    this.tools.axe.rotation.set(GRIP_TILT, Math.PI, 0);
    this.tools.spear.rotation.set(GRIP_TILT, 0, 0);
    this.tools.sack.position.y = -0.4;
    this.rig.grip.add(this.tools.group);
    this.rig.joints.chest.add(backpack());
  }
  get object() {
    return this.rig.group;
  }
  swing() {
    this.sinceSwing = 0;
  }
  sync(player: Player, { speed, collapse, dt }: BodyFrame) {
    this.sinceSwing += dt;
    this.tools.show(player);
    const isRaising = this.sinceSwing < 0.12;
    this.motion.update(
      {
        speed,
        crouch: 0,
        windup: isRaising ? 1 : 0,
        strike: isRaising
          ? 0
          : 1 - smoothstep(this.sinceSwing, 0.24, SWING_SECONDS),
        stagger: 0,
        collapse,
      },
      dt,
    );
  }
  dispose() {
    this.rig.dispose();
  }
}
/** The player of this computer. Only the camera behind the back shows this body. */
export class PlayerBody {
  private readonly body = new Survivor(PLAYER_OUTFIT);
  readonly object = this.body.object;
  constructor(private readonly sim: Simulation) {}
  swing() {
    this.body.swing();
  }
  sync({ groundY, speed, dt }: PlayerFrame) {
    const { player } = this.sim.state;
    this.object.visible = player.thirdPerson && player.condition === "up";
    if (!this.object.visible) return;
    this.object.position.set(player.position.x, groundY, player.position.z);
    this.object.rotation.y = player.yaw;
    this.body.sync(player, { speed, collapse: 0, dt });
  }
}
/** A friend on another computer. Its position arrives in small jumps and is smoothed. */
export class CompanionBody {
  private readonly body: Survivor;
  private readonly tag: NameTag;
  readonly object: THREE.Object3D;
  private readonly path: SmoothFollow;
  private collapse = 0;
  private altitude: number;
  constructor(
    { id, name, position, yaw, altitude }: Player,
    private readonly ground: GroundHeight,
  ) {
    this.altitude = altitude;
    const outfit = Number(id.slice(1)) % COMPANION_OUTFITS.length;
    this.body = new Survivor(COMPANION_OUTFITS[outfit]!);
    this.object = this.body.object;
    this.path = new SmoothFollow(position);
    this.object.rotation.y = yaw;
    this.tag = new NameTag(name);
    this.object.add(this.tag.object);
  }
  swing() {
    this.body.swing();
  }
  sync(player: Player, { dt, camera }: { dt: number; camera: THREE.Camera }) {
    this.object.visible = player.condition !== "out";
    const isDown = player.condition === "down";
    const fall = (isDown ? dt : -dt) / COLLAPSE_SECONDS;
    this.collapse = clamp(this.collapse + fall, 0, 1);
    this.body.sync(player, {
      speed: this.path.speed,
      collapse: this.collapse,
      dt,
    });
    this.tag.sync(player, camera.position.distanceTo(this.object.position));
  }
  /** Moves the body. A camera that follows it must read the position after this. */
  follow({ position: goal, yaw, altitude }: Player, dt: number) {
    const { position, rotation } = this.object;
    this.path.update(goal, dt);
    const { x, z } = this.path.position;
    this.altitude +=
      (altitude - this.altitude) * (1 - Math.exp(-HEIGHT_SMOOTHING * dt));
    position.set(x, this.ground(x, z) + this.altitude, z);
    rotation.y +=
      angleDelta(yaw, rotation.y) * (1 - Math.exp(-TURN_SMOOTHING * dt));
  }
  dispose() {
    this.object.removeFromParent();
    this.tag.dispose();
    this.body.dispose();
  }
}
function backpack() {
  const canvas = forestMaterial({
    color: "#5f5541",
    roughness: 0.95,
  });
  const box = (size: THREE.Vector3Tuple, at: THREE.Vector3Tuple) => {
    const mesh = new THREE.Mesh(
      new RoundedBoxGeometry(...size, 4, 0.06),
      canvas,
    );
    mesh.position.set(...at);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  const pack = new THREE.Group();
  const roll = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.075, 0.3, 8, 18).rotateZ(Math.PI / 2),
    canvas,
  );
  roll.position.set(0, 0.17, -0.24);
  roll.castShadow = true;
  pack.add(
    box([0.34, 0.42, 0.2], [0, -0.08, -0.225]),
    box([0.25, 0.18, 0.09], [0, -0.16, -0.35]),
    roll,
  );
  return pack;
}
