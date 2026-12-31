import * as THREE from "three";
import type { Player } from "../domain/types";
import { band, loft } from "./actors/block-mesh";
import { axeAsset } from "./assets";
import { forestMaterial } from "./materials";
const material = (color: string, roughness = 0.9) =>
  forestMaterial({ color, roughness });
const wood = material("#8b6341"),
  metal = material("#a7b2ad", 0.42),
  sackcloth = material("#8a7650"),
  rope = material("#4a3620");
/** A tied sack. The hand holds it at the neck, which is the origin. */
function sackGeometry() {
  const profile = [
    [0.09, 0.075],
    [0.03, 0.04],
    [-0.06, 0.045],
    [-0.13, 0.13],
    [-0.27, 0.2],
    [-0.39, 0.185],
    [-0.46, 0.11],
  ] as const;
  return loft(
    profile.map(([y, radius]) => ({ y, rx: radius, rz: radius * 0.9 })),
    { sides: 9, boxy: 1, rough: 0.07 },
  );
}
function shape(
  geometry: THREE.BufferGeometry,
  mat: THREE.Material,
  [x, y, z]: THREE.Vector3Tuple,
) {
  if (!geometry.hasAttribute("normal")) geometry.computeVertexNormals();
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
      shape(sackGeometry(), sackcloth, [0, 0, 0]),
      shape(
        band({ y: 0, rx: 0.05, rz: 0.05 }, { height: 0.03 }),
        rope,
        [0, -0.045, 0],
      ),
    );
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
