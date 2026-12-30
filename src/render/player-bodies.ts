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
const SWING_SECONDS = 0.45;
const COLLAPSE_SECONDS = 0.6;
const POSITION_SMOOTHING = 14;
const TURN_SMOOTHING = 12;
/** A friend who moved further than this in one frame came back at dawn. */
const TELEPORT_DISTANCE = 6;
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
    this.tools.axe.rotation.set(1.35, 0, 0);
    this.tools.spear.rotation.set(1.35, 0, 0);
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
  private speed = 0;
  private collapse = 0;
  constructor(
    { id, name, position, yaw }: Player,
    private readonly ground: GroundHeight,
  ) {
    const outfit = Number(id.slice(1)) % COMPANION_OUTFITS.length;
    this.body = new Survivor(COMPANION_OUTFITS[outfit]!);
    this.object = this.body.object;
    this.object.position.set(position.x, 0, position.z);
    this.object.rotation.y = yaw;
    this.tag = new NameTag(name);
    this.object.add(this.tag.object);
  }
  swing() {
    this.body.swing();
  }
  sync(player: Player, { dt, camera }: { dt: number; camera: THREE.Camera }) {
    this.object.visible = player.condition !== "out";
    this.follow(player, dt);
    const isDown = player.condition === "down";
    const fall = (isDown ? dt : -dt) / COLLAPSE_SECONDS;
    this.collapse = clamp(this.collapse + fall, 0, 1);
    this.body.sync(player, { speed: this.speed, collapse: this.collapse, dt });
    this.tag.sync(player, camera.position.distanceTo(this.object.position));
  }
  private follow({ position: goal, yaw }: Player, dt: number) {
    const { position, rotation } = this.object;
    const gap = Math.hypot(goal.x - position.x, goal.z - position.z);
    const blend =
      gap > TELEPORT_DISTANCE ? 1 : 1 - Math.exp(-POSITION_SMOOTHING * dt);
    position.x += (goal.x - position.x) * blend;
    position.z += (goal.z - position.z) * blend;
    position.y = this.ground(position.x, position.z);
    if (dt > 0) {
      const speed = gap > TELEPORT_DISTANCE ? 0 : (gap * blend) / dt;
      this.speed += (speed - this.speed) * Math.min(1, dt * 10);
    }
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
