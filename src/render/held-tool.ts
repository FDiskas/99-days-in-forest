import * as THREE from "three";
import type { Player } from "../domain/types";
import { createFist } from "./actors/fist";
import { axeAsset } from "./assets";
import { forestMaterial } from "./materials";
const material = (color: string, roughness = 0.9) =>
  forestMaterial({ color, roughness });
const wood = material("#8b6341"),
  metal = material("#a7b2ad", 0.42),
  sackcloth = material("#6f6248");
/** The spear points forward, ready to thrust. */
const SPEAR_TILT = -0.8;
const SWING_SECONDS = 0.48;
function shape(
  geometry: THREE.BufferGeometry,
  mat: THREE.Material,
  [x, y, z]: THREE.Vector3Tuple,
) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}
/** The three tools of the player. Only the selected one is visible, and none while building. */
export class ToolSet {
  readonly group = new THREE.Group();
  readonly axe = new THREE.Group();
  readonly spear = new THREE.Group();
  readonly sack = new THREE.Group();
  constructor() {
    this.axe.add(axeAsset());
    this.spear.add(
      shape(
        new THREE.CylinderGeometry(0.02, 0.025, 1.6, 10),
        wood,
        [0, 0.3, 0],
      ),
      shape(new THREE.ConeGeometry(0.05, 0.3, 4), metal, [0, 1.21, 0]),
    );
    this.sack.add(
      shape(new THREE.SphereGeometry(0.26, 20, 14), sackcloth, [0, 0.18, 0]),
    );
    this.sack.scale.y = 0.8;
    this.group.add(this.axe, this.spear, this.sack);
  }
  show(player: Player) {
    this.axe.visible = player.slot === 1;
    this.spear.visible = player.slot === 2 && !!player.spear;
    this.sack.visible = player.slot === 3;
    this.axe.scale.setScalar(1 + (player.axe - 1) * 0.13);
    this.spear.scale.setScalar(1 + Math.max(0, player.spear - 1) * 0.1);
  }
}
/** The first person view of the player's hand. */
export class HeldTool {
  private readonly tools = new ToolSet();
  readonly group = this.tools.group;
  private readonly fist = createFist();
  private sinceSwing = Infinity;
  constructor(camera: THREE.Camera) {
    this.tools.axe.rotation.set(-0.18, 0.92, -0.25);
    this.tools.spear.rotation.set(SPEAR_TILT, 0, 0.1);
    this.group.add(this.fist);
    camera.add(this.group);
  }
  swing() {
    this.sinceSwing = 0;
  }
  update(player: Player, { time, dt, moving }: ToolFrame) {
    this.group.visible = !player.thirdPerson && player.condition === "up";
    this.tools.show(player);
    this.sinceSwing += dt;
    const phase = Math.min(1, this.sinceSwing / SWING_SECONDS);
    const windup = phase < 0.22 ? Math.sin(((phase / 0.22) * Math.PI) / 2) : 0;
    const strike =
      phase < 0.22 ? 0 : Math.sin(((phase - 0.22) / 0.78) * Math.PI);
    const isThrust = player.slot === 2;
    this.fist.rotation.x = isThrust ? SPEAR_TILT : 0;
    const arc = isThrust ? 0.85 : 1.52;
    this.group.rotation.set(
      -strike * arc + windup * (isThrust ? 0.2 : 0.66),
      0,
      isThrust ? strike * 0.12 : -strike * 0.38 + windup * 0.24,
    );
    this.group.position.set(
      0.42 - (isThrust ? strike * 0.16 : 0),
      -0.44 + (moving ? Math.sin(time * 10) * 0.018 : 0) - strike * 0.09,
      -0.75 - strike * (isThrust ? 0.55 : 0.24),
    );
  }
}
export type ToolFrame = { time: number; dt: number; moving: boolean };
