import * as THREE from "three";
import { isAtLadder } from "../domain/climbing";
import { angleDelta } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import type { Player, State, SwingResult, Vec2 } from "../domain/types";
import { AdventurerMotion } from "./actors/adventurer-motion";
import { createAdventurerRig, type Outfit } from "./actors/adventurer-rig";
import type { GroundHeight } from "./actors/animal-actor";
import { NO_SIGN, type Sign, type SignMoment } from "./actors/left-arm-signs";
import type { Blow } from "./actors/tool-holds";
import { FurCollar } from "./fur-collar";
import { SHADOW_ONLY_LAYER } from "./layers";
import { NameTag } from "./name-tag";
import { SmoothFollow } from "./smooth-follow";
import { SpeechBubble } from "./speech-bubble";
import { ToolSet } from "./tool-set";
const COLLAPSE_SECONDS = 0.6;
const TURN_SMOOTHING = 12;
const HEIGHT_SMOOTHING = 14;
const RISE_SMOOTHING = 16;
/** Faster changes of the height are jumps of the rules. */
const FASTEST_RISE = 12;
/** Feet on a slope go up or down from the middle of the body by at most this much. */
const STEEPEST_STEP = 0.35;
/** Friends wear other vests, so that everyone can tell who is who. */
const COMPANION_VESTS = ["#7a3b2e", "#31506b", "#8a6a2c"];
const { clamp } = THREE.MathUtils;
export type PlayerFrame = { groundY: number; dt: number };
type BodyFrame = {
  /** Metres per second in the world. */
  velocity: Vec2;
  /** Height of the drawn feet above the ground. */
  altitude: number;
  collapse: number;
  isOnLadder: boolean;
  dt: number;
};
/** The main character with the three tools. */
class Survivor {
  private readonly rig;
  private readonly motion;
  private readonly tools = new ToolSet();
  private readonly collar = new FurCollar();
  private blow: Blow = { sinceSwing: Infinity, result: "air" };
  private sign: SignMoment = NO_SIGN;
  private altitude: number | null = null;
  private rise = 0;
  constructor(
    outfit: Outfit,
    private readonly ground: GroundHeight,
  ) {
    this.rig = createAdventurerRig(outfit);
    this.motion = new AdventurerMotion(this.rig);
    this.rig.grip.add(this.tools.group);
    this.rig.joints.chest.add(this.collar.object);
  }
  get object() {
    return this.rig.group;
  }
  swing(result: SwingResult) {
    this.blow = { sinceSwing: 0, result };
  }
  show(sign: Sign) {
    this.sign = { sign, since: 0 };
  }
  /** The body of the own player leaves the picture, but keeps its shadow. */
  showOnlyShadow(isHidden: boolean) {
    this.object.traverse(({ layers }) =>
      layers.set(isHidden ? SHADOW_ONLY_LAYER : 0),
    );
  }
  sync(player: Player, frame: BodyFrame) {
    const { velocity, altitude, collapse, isOnLadder, dt } = frame;
    this.blow.sinceSwing += dt;
    this.sign = { ...this.sign, since: this.sign.since + dt };
    this.collar.object.visible = player.hasCoat;
    this.updateRise(altitude, dt);
    const { y: yaw } = this.object.rotation;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    this.motion.update(
      {
        forward: velocity.x * sin + velocity.z * cos,
        sideways: velocity.x * cos - velocity.z * sin,
        rise: this.rise,
        altitude,
        yaw,
        pitch: player.pitch,
        slot: player.slot,
        sign: this.sign,
        isCrouching: player.isCrouching,
        isOnLadder,
        collapse,
        ground: (x, z) => this.groundAt(x, z, altitude),
        ...this.blow,
      },
      dt,
    );
    this.tools.show(player);
    this.tools.group.visible = collapse === 0;
    this.stowTools(player);
  }
  dispose() {
    this.collar.dispose();
    this.rig.dispose();
  }
  /** The ground beside the feet. Everything that players climb on is flat. */
  private groundAt(x: number, z: number, altitude: number) {
    if (altitude > 0) return 0;
    const { position, rotation } = this.object;
    const sin = Math.sin(rotation.y),
      cos = Math.cos(rotation.y);
    const height = this.ground(
      position.x + x * cos + z * sin,
      position.z - x * sin + z * cos,
    );
    return clamp(height - position.y, -STEEPEST_STEP, STEEPEST_STEP);
  }
  private updateRise(altitude: number, dt: number) {
    const last = this.altitude ?? altitude;
    this.altitude = altitude;
    if (!dt) return;
    const rise = clamp((altitude - last) / dt, -FASTEST_RISE, FASTEST_RISE);
    this.rise += (rise - this.rise) * (1 - Math.exp(-RISE_SMOOTHING * dt));
  }
  /** Both hands hold the ladder, so the tool hangs on the back. */
  private stowTools({ slot }: Player) {
    const { grip, holster } = this.rig;
    const place = this.motion.isClimbing ? holster : grip;
    if (this.tools.group.parent !== place) place.add(this.tools.group);
    const { at, turn } = HOLSTERS[slot === 3 ? "sack" : "weapon"];
    holster.position.set(...at);
    holster.rotation.set(...turn);
  }
}
/** Places of tools on the back, seen from the lower end of the chest. */
const HOLSTERS: Record<
  "weapon" | "sack",
  { at: THREE.Vector3Tuple; turn: THREE.Vector3Tuple }
> = {
  weapon: { at: [-0.14, 0.02, -0.17], turn: [0, Math.PI / 2, -0.45] },
  sack: { at: [0, 0.42, -0.34], turn: [0, 0, 0] },
};
/**
 * The player of this computer. The camera behind the back shows this body,
 * the first person view only its shadow.
 */
export class PlayerBody {
  private readonly body: Survivor;
  readonly object: THREE.Object3D;
  /** The body stands exactly where the rules say. This only measures its velocity. */
  private readonly path: SmoothFollow;
  constructor(
    private readonly sim: Simulation,
    ground: GroundHeight,
  ) {
    const { look } = sim.state.player;
    this.body = new Survivor({ look }, ground);
    this.object = this.body.object;
    this.path = new SmoothFollow(sim.state.player.position);
  }
  swing(result: SwingResult) {
    this.body.swing(result);
  }
  show(sign: Sign) {
    this.body.show(sign);
  }
  sync({ groundY, dt }: PlayerFrame) {
    const { player } = this.sim.state;
    const { position, altitude, yaw } = player;
    this.path.update(position, dt);
    this.object.visible = player.condition === "up";
    if (!this.object.visible) return;
    this.body.showOnlyShadow(!player.thirdPerson);
    this.object.position.set(position.x, groundY, position.z);
    this.object.rotation.y = yaw;
    const { velocity } = this.path;
    this.body.sync(player, {
      velocity,
      altitude,
      collapse: 0,
      isOnLadder: isAtLadder(player, this.sim.state),
      dt,
    });
  }
}
/** A friend on another computer. Its position arrives in small jumps and is smoothed. */
export class CompanionBody {
  private readonly body: Survivor;
  private readonly tag: NameTag;
  private readonly bubble = new SpeechBubble();
  readonly object: THREE.Object3D;
  private readonly path: SmoothFollow;
  private collapse = 0;
  private altitude: number;
  constructor(
    { id, name, look, position, yaw, altitude }: Player,
    private readonly place: { state: State; ground: GroundHeight },
  ) {
    this.altitude = altitude;
    const vest = Number(id.slice(1)) % COMPANION_VESTS.length;
    this.body = new Survivor(
      { look, vest: COMPANION_VESTS[vest] },
      place.ground,
    );
    this.object = this.body.object;
    this.path = new SmoothFollow(position);
    this.object.rotation.y = yaw;
    this.tag = new NameTag(name);
    this.object.add(this.tag.object, this.bubble.object);
  }
  swing(result: SwingResult) {
    this.body.swing(result);
  }
  show(sign: Sign) {
    this.body.show(sign);
  }
  say(text: string) {
    this.bubble.say(text);
  }
  sync(player: Player, { dt, camera }: { dt: number; camera: THREE.Camera }) {
    this.object.visible = player.condition !== "out";
    const isDown = player.condition === "down";
    const fall = (isDown ? dt : -dt) / COLLAPSE_SECONDS;
    this.collapse = clamp(this.collapse + fall, 0, 1);
    this.body.sync(player, {
      velocity: this.path.velocity,
      altitude: this.altitude,
      collapse: this.collapse,
      isOnLadder: isAtLadder(player, this.place.state),
      dt,
    });
    const distance = camera.position.distanceTo(this.object.position);
    this.tag.sync(player, distance);
    this.bubble.sync(distance, dt);
  }
  /** Moves the body. A camera that follows it must read the position after this. */
  follow({ position: goal, yaw, altitude }: Player, dt: number) {
    const { position, rotation } = this.object;
    this.path.update(goal, dt);
    const { x, z } = this.path.position;
    this.altitude +=
      (altitude - this.altitude) * (1 - Math.exp(-HEIGHT_SMOOTHING * dt));
    position.set(x, this.place.ground(x, z) + this.altitude, z);
    rotation.y +=
      angleDelta(yaw, rotation.y) * (1 - Math.exp(-TURN_SMOOTHING * dt));
  }
  dispose() {
    this.object.removeFromParent();
    this.tag.dispose();
    this.bubble.dispose();
    this.body.dispose();
  }
}
