import * as THREE from "three";
import { distance, heightAt, towards } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import type { Chest, GroundKind, Resource, Loot, Vec2 } from "../domain/types";
import { axeAsset, pbr } from "./assets";
import { rockGeometry } from "./terrain";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { joinParts } from "./join-parts";
import { forestMaterial } from "./materials";
/** Metres around a falling tree in which its wood stays hidden. */
const TREE_REACH = 2.6;
const mats = {
  log: forestMaterial({ color: "#90623b", roughness: 1 }),
  end: forestMaterial({ color: "#c9a578", roughness: 0.9 }),
  coal: forestMaterial({ color: "#24272c", roughness: 0.8 }),
  gas: forestMaterial({
    color: "#bd3f2a",
    roughness: 0.53,
    metalness: 0.28,
  }),
  seed: forestMaterial({
    color: "#ddaf56",
    emissive: "#6d4100",
    emissiveIntensity: 0.65,
    roughness: 0.67,
  }),
  dark: forestMaterial({ color: "#373b36", roughness: 0.64 }),
  wood: forestMaterial({ color: "#745236", roughness: 0.92 }),
  fur: forestMaterial({ color: "#6b5846", roughness: 1 }),
  hide: forestMaterial({ color: "#a98d6c", roughness: 0.95 }),
  bone: forestMaterial({ color: "#d9cfb4", roughness: 0.7 }),
  board: forestMaterial({ color: "#2f6b45", roughness: 0.6 }),
  glass: forestMaterial({
    color: "#ffb45a",
    emissive: "#ff8a1e",
    emissiveIntensity: 1.4,
    roughness: 0.25,
  }),
  metal: forestMaterial({
    color: "#aaa175",
    metalness: 0.67,
    roughness: 0.4,
  }),
};
const GROUND_KINDS: GroundKind[] = [
  "log",
  "coal",
  "gas",
  "seed",
  "pelt",
  "bone",
  "part",
  "javelin",
];
const MODEL_DISTANCE = 4;
/** Half the size of the largest thing. */
const LARGEST_RADIUS = 1.5;
type ChestModel = { group: THREE.Group; lid: THREE.Object3D };
function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
/** A spear for throwing. It points up and its middle is the origin. */
export function javelinModel() {
  const group = new THREE.Group();
  group.add(
    mesh(new THREE.CylinderGeometry(0.018, 0.014, 1.35, 8), mats.wood),
    mesh(new THREE.ConeGeometry(0.036, 0.2, 5), mats.bone, 0, 0.76),
    mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.09, 8), mats.hide, 0, 0.64),
  );
  return joinParts(group);
}
/** A rolled pelt with its fur outside, tied with a strap. */
function peltParts() {
  const roll = mesh(
    new THREE.CylinderGeometry(0.2, 0.21, 0.78, 14, 6),
    mats.fur,
    0,
    0.21,
  );
  const position = roll.geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const tuft = 1 + 0.13 * Math.sin(y * 41 + x * 57) * Math.cos(z * 63);
    position.setXYZ(i, x * tuft, y, z * tuft);
  }
  roll.geometry.computeVertexNormals();
  roll.rotation.z = Math.PI / 2;
  const straps = [-0.2, 0.2].map((x) => {
    const strap = mesh(
      new THREE.TorusGeometry(0.215, 0.018, 6, 20),
      mats.dark,
      x,
      0.21,
    );
    strap.rotation.y = Math.PI / 2;
    return strap;
  });
  const flap = mesh(
    new RoundedBoxGeometry(0.74, 0.03, 0.26, 2, 0.012),
    mats.hide,
    0,
    0.03,
    0.24,
  );
  return [roll, ...straps, flap];
}
function boneParts() {
  const shaft = mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.52, 10),
    mats.bone,
    0,
    0.12,
  );
  shaft.rotation.z = Math.PI / 2;
  const knobs = [-1, 1].flatMap((end) =>
    [-1, 1].map((side) =>
      mesh(
        new THREE.SphereGeometry(0.068, 10, 8),
        mats.bone,
        end * 0.28,
        0.12,
        side * 0.045,
      ),
    ),
  );
  return [shaft, ...knobs];
}
/** A circuit board with two glowing valves and a coil. */
function partParts() {
  const coil = mesh(
    new THREE.TorusGeometry(0.075, 0.034, 8, 18),
    mats.metal,
    0.13,
    0.33,
    0.06,
  );
  return [
    mesh(new THREE.BoxGeometry(0.52, 0.4, 0.035), mats.board, 0, 0.3),
    ...[-0.16, -0.02].flatMap((x) => [
      mesh(
        new THREE.CapsuleGeometry(0.045, 0.11, 4, 10),
        mats.glass,
        x,
        0.36,
        0.07,
      ),
      mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 0.05, 10),
        mats.dark,
        x,
        0.27,
        0.07,
      ),
    ]),
    coil,
    mesh(new THREE.BoxGeometry(0.44, 0.045, 0.05), mats.metal, 0, 0.14, 0.03),
  ];
}
function resourceModel(kind: GroundKind) {
  const group = new THREE.Group();
  if (kind === "pelt") group.add(...peltParts());
  if (kind === "bone") group.add(...boneParts());
  if (kind === "part") group.add(...partParts());
  if (kind === "javelin") {
    const spear = javelinModel();
    spear.rotation.z = Math.PI * 0.86;
    spear.position.y = 0.58;
    group.add(spear);
  }
  if (kind === "log") {
    const bark = mesh(
      new THREE.CylinderGeometry(0.2, 0.22, 0.85, 16, 2),
      mats.log,
      0,
      0.24,
    );
    bark.rotation.z = Math.PI / 2;
    group.add(bark);
    for (const x of [-0.43, 0.43]) {
      const cap = mesh(new THREE.CircleGeometry(0.2, 10), mats.end, x, 0.24, 0);
      cap.rotation.y = x < 0 ? -Math.PI / 2 : Math.PI / 2;
      group.add(cap);
    }
  }
  if (kind === "coal")
    group.add(mesh(rockGeometry(0.26, 2), mats.coal, 0, 0.34));
  if (kind === "seed") {
    const seed = mesh(
      new THREE.IcosahedronGeometry(0.36, 1),
      mats.seed,
      0,
      0.37,
    );
    seed.scale.set(0.8, 1.3, 0.8);
    group.add(seed);
    const stem = mesh(
      new THREE.ConeGeometry(0.13, 0.25, 6),
      mats.wood,
      0,
      0.85,
    );
    group.add(stem);
  }
  if (kind === "gas") {
    group.add(
      mesh(new RoundedBoxGeometry(0.49, 0.65, 0.3, 3, 0.04), mats.gas, 0, 0.35),
      mesh(new THREE.BoxGeometry(0.17, 0.18, 0.12), mats.dark, 0.09, 0.75),
      mesh(new THREE.BoxGeometry(0.28, 0.11, 0.08), mats.dark, -0.06, 0.72),
    );
  }
  return group;
}
function lootModel(loot: Loot) {
  if (loot.kind === "resource") return resourceModel(loot.resource);
  const group = new THREE.Group();
  if (loot.tool === "axe") {
    const axe = axeAsset();
    axe.scale.setScalar(1.45);
    axe.rotation.z = -0.42;
    group.add(axe);
  } else if (loot.tool === "spear") {
    group.add(
      mesh(
        new THREE.CylinderGeometry(0.035, 0.04, 1.05, 10),
        mats.wood,
        0,
        0.36,
      ),
      mesh(new THREE.ConeGeometry(0.095, 0.32, 6), mats.metal, 0, 1.02),
    );
    group.rotation.z = 0.2;
  } else {
    const cloth = forestMaterial({
      color: loot.level === 3 ? "#454b35" : "#746449",
      roughness: 1,
    });
    group.add(
      mesh(new RoundedBoxGeometry(0.49, 0.59, 0.3, 4, 0.09), cloth, 0, 0.32, 0),
      mesh(
        new RoundedBoxGeometry(0.4, 0.27, 0.12, 3, 0.04),
        cloth,
        0,
        0.22,
        0.18,
      ),
      mesh(
        new RoundedBoxGeometry(0.35, 0.023, 0.025, 2, 0.008),
        mats.dark,
        0,
        0.34,
        0.245,
      ),
      mesh(
        new THREE.TorusGeometry(0.09, 0.016, 8, 18, Math.PI),
        mats.dark,
        0,
        0.624,
        0,
      ),
    );
    for (const x of [-0.16, 0.16]) {
      const strap = mesh(
        new THREE.TorusGeometry(0.235, 0.034, 10, 20, Math.PI),
        mats.dark,
        x,
        0.32,
        -0.13,
      );
      strap.rotation.y = Math.PI / 2;
      strap.rotation.z = Math.PI;
      group.add(strap);
      group.add(
        mesh(
          new RoundedBoxGeometry(0.05, 0.46, 0.022, 2, 0.009),
          mats.dark,
          x,
          0.32,
          0.165,
        ),
      );
    }
  }
  return group;
}
function chestModel(): ChestModel {
  const group = new THREE.Group();
  const boards = forestMaterial({
    ...pbr("bark"),
    color: "#a78d70",
    roughness: 0.96,
  });
  group.add(mesh(new THREE.BoxGeometry(1.35, 0.13, 0.85), boards, 0, 0.115));
  for (const z of [-0.365, 0.365])
    group.add(
      mesh(new THREE.BoxGeometry(1.35, 0.55, 0.12), boards, 0, 0.39, z),
    );
  for (const x of [-0.615, 0.615])
    group.add(mesh(new THREE.BoxGeometry(0.12, 0.55, 0.62), boards, x, 0.39));
  const lid = new THREE.Group();
  lid.position.set(0, 0.72, -0.38);
  lid.add(
    mesh(
      new RoundedBoxGeometry(1.41, 0.2, 0.9, 2, 0.025),
      boards,
      0,
      0.05,
      0.38,
    ),
  );
  for (const x of [-0.46, 0.46]) {
    for (const z of [-0.441, 0.441]) {
      group.add(
        mesh(new THREE.BoxGeometry(0.11, 0.59, 0.033), mats.metal, x, 0.375, z),
      );
      for (const y of [0.15, 0.61])
        group.add(
          mesh(
            new THREE.SphereGeometry(0.024, 6, 6),
            mats.dark,
            x,
            y,
            z * 1.04,
          ),
        );
    }
    lid.add(
      mesh(
        new THREE.BoxGeometry(0.11, 0.025, 0.93),
        mats.metal,
        x,
        0.155,
        0.38,
      ),
    );
  }
  group.add(
    mesh(new THREE.BoxGeometry(0.25, 0.22, 0.12), mats.metal, 0, 0.62, 0.48),
  );
  const chest = joinParts(group);
  const joinedLid = joinParts(lid);
  joinedLid.position.copy(lid.position);
  chest.add(joinedLid);
  return { group: chest, lid: joinedLid };
}
/** A copy shares the geometry of its model. */
function copyOf({ group, lid }: ChestModel): ChestModel {
  const copy = group.clone();
  return { group: copy, lid: copy.children[group.children.indexOf(lid)]! };
}
export class PropsView {
  private readonly resourceModels = new Map(
    GROUND_KINDS.map((kind) => [kind, joinParts(resourceModel(kind))]),
  );
  private readonly chestModel: ChestModel;
  private resources = new Map<string, THREE.Group>();
  private hidden: { place: Vec2; until: number }[] = [];
  private chests = new Map<string, ChestModel & { loot?: THREE.Group }>();
  constructor(
    private scene: THREE.Scene,
    private sim: Simulation,
  ) {
    Object.assign(mats.log, pbr("bark"));
    this.chestModel = chestModel();
    for (const chest of sim.world.chests) this.addChest(chest);
  }
  private get models() {
    return [...this.resourceModels.values(), this.chestModel.group];
  }
  /** Shows one of each thing, so that the first real one does not wait for its shaders. */
  prepare() {
    const { position, yaw } = this.sim.state.player;
    for (const model of this.models) {
      this.locate(model, towards(position, yaw, MODEL_DISTANCE));
      this.scene.add(model);
    }
  }
  hideModels() {
    for (const model of this.models) model.removeFromParent();
  }
  dispose() {
    for (const model of this.models)
      model.traverse((part) => {
        if (part instanceof THREE.Mesh) part.geometry.dispose();
      });
  }
  /** What nobody can see leaves the scene, because even hidden things cost time in it. */
  private showWithin(reach: number, group: THREE.Group, position: Vec2) {
    const gap = distance(position, this.sim.state.player.position);
    if (gap > reach + LARGEST_RADIUS) group.removeFromParent();
    else if (!group.parent) this.scene.add(group);
  }
  private locate(group: THREE.Object3D, position: { x: number; z: number }) {
    group.position.set(
      position.x,
      heightAt(position.x, position.z, this.sim.state.seed),
      position.z,
    );
  }
  private addResource(resource: Resource) {
    const group = this.resourceModels.get(resource.kind)!.clone();
    this.locate(group, resource.position);
    this.resources.set(resource.id, group);
  }
  private addChest(chest: Chest) {
    const model = copyOf(this.chestModel);
    this.locate(model.group, chest.position);
    model.group.rotation.y = (Number(chest.id.slice(1)) * 0.87) % 6;
    this.chests.set(chest.id, model);
  }
  /** New wood at this place stays hidden until its tree lies on the ground. */
  hideNewWood(place: Vec2, until: number) {
    this.hidden.push({ place, until });
  }
  private isHidden({ id, position }: Resource) {
    return (
      !this.resources.has(id) &&
      this.hidden.some(({ place }) => distance(place, position) < TREE_REACH)
    );
  }
  /** @param reach Metres from the player to the end of the view. */
  sync(time: number, reach: number) {
    this.hidden = this.hidden.filter(({ until }) => until > time);
    const active = this.sim.activeResources.filter((r) => !this.isHidden(r));
    const ids = new Set(active.map((r) => r.id));
    for (const r of active) {
      if (!this.resources.has(r.id)) this.addResource(r);
      const group = this.resources.get(r.id)!;
      group.rotation.y = time * 0.22 + Number(r.id.slice(1)) * 0.4;
      this.showWithin(reach, group, r.position);
    }
    for (const [id, group] of this.resources)
      if (!ids.has(id)) {
        group.removeFromParent();
        this.resources.delete(id);
      }
    for (const chest of this.sim.world.chests) {
      const model = this.chests.get(chest.id)!;
      this.showWithin(reach, model.group, chest.position);
      const open = this.sim.state.openedChests.includes(chest.id);
      model.lid.rotation.x = open ? -1.48 : 0;
      if (open && !this.sim.state.lootedChests.includes(chest.id)) {
        if (!model.loot) {
          const loot = chest.loot;
          model.loot = lootModel(loot);
          model.loot.position.set(0, 0.72, 0);
          model.group.add(model.loot);
        }
        model.loot.rotation.y = time;
        model.loot.position.y = 0.87 + Math.sin(time * 2) * 0.045;
        model.loot.userData.lootKind =
          chest.loot.kind === "upgrade" ? chest.loot.tool : chest.loot.resource;
      } else if (model.loot) {
        model.group.remove(model.loot);
        model.loot = undefined;
      }
    }
  }
}
