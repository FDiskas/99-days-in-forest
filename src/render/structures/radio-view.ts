import * as THREE from "three";
import { uniform } from "three/tsl";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import { RADIO_PARTS } from "../../domain/constants";
import { isRadioWhole } from "../../domain/story";
import type { State } from "../../domain/types";
import { forestMaterial } from "../materials";
const STAND_HEIGHT = 0.62;
const CASE = { width: 0.78, height: 0.42, depth: 0.36 } as const;
const VALVE_GAP = 0.15;
const LAMP = {
  off: new THREE.Color("#120404"),
  ready: new THREE.Color("#37ff6a"),
  calling: new THREE.Color("#ffb02e"),
} as const;
function solid(geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
/** The radio beside the fire. Every part that it gets is a new glowing valve. */
export class RadioView {
  readonly object = new THREE.Group();
  private readonly valves: THREE.Object3D[];
  private readonly antenna: THREE.Object3D;
  private readonly light = uniform(LAMP.off.clone());
  private readonly materials = {
    case: forestMaterial({ color: "#4d5a40", roughness: 0.7, metalness: 0.2 }),
    panel: forestMaterial({ color: "#1f211d", roughness: 0.8 }),
    dial: forestMaterial({ color: "#d9cfae", roughness: 0.6 }),
    metal: forestMaterial({ color: "#9aa3a5", roughness: 0.4, metalness: 0.7 }),
    valve: forestMaterial({
      color: "#ffc078",
      emissive: "#ff8a1e",
      emissiveIntensity: 2.2,
      roughness: 0.25,
    }),
  };
  /** @param stand The wooden stand, already dressed. */
  constructor(stand: THREE.Object3D) {
    this.valves = this.createValves();
    this.antenna = this.createAntenna();
    this.object.add(stand, ...this.createCase(), ...this.valves, this.antenna);
  }
  private createCase() {
    const { materials } = this;
    const { width, height, depth } = CASE;
    const middle = STAND_HEIGHT + height / 2;
    const front = depth / 2;
    const box = solid(
      new THREE.BoxGeometry(width, height, depth),
      materials.case,
    );
    box.position.y = middle;
    const panel = solid(
      new THREE.BoxGeometry(width - 0.08, height - 0.08, 0.02),
      materials.panel,
    );
    panel.position.set(0, middle, front);
    const dials = [-0.24, -0.06].map((x) => {
      const dial = solid(
        new THREE.CylinderGeometry(0.07, 0.07, 0.03, 20),
        materials.dial,
      );
      dial.rotation.x = Math.PI / 2;
      dial.position.set(x, middle + 0.05, front + 0.015);
      return dial;
    });
    const slits = [0, 1, 2, 3].map((i) => {
      const slit = solid(
        new THREE.BoxGeometry(0.2, 0.014, 0.012),
        materials.metal,
      );
      slit.position.set(0.2, middle + 0.09 - i * 0.045, front + 0.014);
      return slit;
    });
    const lampMaterial = forestMaterial({ color: "#1c1c1a", roughness: 0.3 });
    (lampMaterial as MeshStandardNodeMaterial).emissiveNode = this.light;
    const lamp = solid(new THREE.SphereGeometry(0.028, 12, 8), lampMaterial);
    lamp.position.set(-0.15, middle - 0.11, front + 0.015);
    return [box, panel, ...dials, ...slits, lamp];
  }
  private createValves() {
    const geometry = new THREE.CapsuleGeometry(0.038, 0.1, 4, 10);
    return Array.from({ length: RADIO_PARTS }, (_, i) => {
      const valve = solid(geometry, this.materials.valve);
      valve.position.set(
        (i - (RADIO_PARTS - 1) / 2) * VALVE_GAP,
        STAND_HEIGHT + CASE.height + 0.07,
        0,
      );
      return valve;
    });
  }
  private createAntenna() {
    const rod = solid(
      new THREE.CylinderGeometry(0.008, 0.014, 2.4, 6).translate(0, 1.2, 0),
      this.materials.metal,
    );
    rod.position.set(0.34, STAND_HEIGHT + CASE.height, -0.12);
    rod.rotation.z = -0.12;
    return rod;
  }
  /** Everything stays visible while the shaders are prepared. */
  prepare() {
    for (const valve of this.valves) valve.visible = true;
    this.antenna.visible = true;
  }
  sync(state: State) {
    this.valves.forEach((valve, i) => (valve.visible = i < state.radioParts));
    this.antenna.visible = isRadioWhole(state);
    const isCalling = state.siegeDay > 0 && !state.isRescued;
    this.light.value.copy(
      isCalling ? LAMP.calling : LAMP[isRadioWhole(state) ? "ready" : "off"],
    );
  }
}
