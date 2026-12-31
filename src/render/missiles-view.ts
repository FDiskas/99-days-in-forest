import * as THREE from "three";
import type { Missile } from "../domain/types";
import { forestMaterial } from "./materials";
import { javelinModel } from "./props";
import { rockGeometry } from "./terrain";
const STONE_SIZE = 0.12;
const STONE_SPIN = 9;
const up = new THREE.Vector3(0, 1, 0);
/** Everything that flies: spears of the players and stones of the enemies. */
export class MissilesView {
  private readonly shown = new Map<string, THREE.Object3D>();
  private readonly models: Record<Missile["kind"], THREE.Object3D>;
  constructor(private readonly scene: THREE.Scene) {
    const stone = new THREE.Mesh(
      rockGeometry(STONE_SIZE, 1),
      forestMaterial({ color: "#8f8d84", roughness: 0.95 }),
    );
    stone.castShadow = true;
    this.models = { stone, javelin: javelinModel() };
  }
  sync(missiles: Missile[], time: number) {
    const flying = new Set(missiles.map(({ id }) => id));
    for (const [id, object] of this.shown)
      if (!flying.has(id)) {
        object.removeFromParent();
        this.shown.delete(id);
      }
    for (const { id, kind, position, height, velocity } of missiles) {
      const object = this.shown.get(id) ?? this.add(id, kind);
      object.position.set(position.x, height, position.z);
      if (kind === "stone")
        object.rotation.set(time * STONE_SPIN, time * STONE_SPIN * 0.7, 0);
      else {
        const way = new THREE.Vector3(velocity.x, velocity.y, velocity.z);
        object.quaternion.setFromUnitVectors(up, way.normalize());
      }
    }
  }
  private add(id: string, kind: Missile["kind"]) {
    const object = this.models[kind].clone();
    this.scene.add(object);
    this.shown.set(id, object);
    return object;
  }
}
