import * as THREE from "three";
import { heightAt } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import type { Chest, Resource, ResourceKind, Loot } from "../domain/types";
import { axeAsset, pbr } from "./assets";
import { rockGeometry } from "./terrain";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { forestMaterial } from "./materials";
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
  metal: forestMaterial({
    color: "#aaa175",
    metalness: 0.67,
    roughness: 0.4,
  }),
};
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
function resourceModel(kind: ResourceKind) {
  const group = new THREE.Group();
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
function chestModel() {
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
    lid,
  );
  return { group, lid };
}
export class PropsView {
  private resources = new Map<string, THREE.Group>();
  private chests = new Map<
    string,
    { group: THREE.Group; lid: THREE.Group; loot?: THREE.Group }
  >();
  private plants = new Map<string, THREE.Mesh>();
  constructor(
    private scene: THREE.Scene,
    private sim: Simulation,
  ) {
    Object.assign(mats.log, pbr("bark"));
    for (const chest of sim.world.chests) this.addChest(chest);
    this.sync(0);
  }
  private locate(group: THREE.Object3D, position: { x: number; z: number }) {
    group.position.set(
      position.x,
      heightAt(position.x, position.z, this.sim.state.seed),
      position.z,
    );
  }
  private addResource(resource: Resource) {
    const group = resourceModel(resource.kind);
    this.locate(group, resource.position);
    this.scene.add(group);
    this.resources.set(resource.id, group);
  }
  private addChest(chest: Chest) {
    const model = chestModel();
    this.locate(model.group, chest.position);
    model.group.rotation.y = (Number(chest.id.slice(1)) * 0.87) % 6;
    this.scene.add(model.group);
    this.chests.set(chest.id, model);
  }
  sync(time: number) {
    const active = this.sim.activeResources;
    const ids = new Set(active.map((r) => r.id));
    for (const r of active) {
      if (!this.resources.has(r.id)) this.addResource(r);
      const group = this.resources.get(r.id)!;
      group.rotation.y = time * 0.22 + Number(r.id.slice(1)) * 0.4;
    }
    for (const [id, group] of this.resources)
      if (!ids.has(id)) {
        this.scene.remove(group);
        this.resources.delete(id);
      }
    for (const chest of this.sim.world.chests) {
      const model = this.chests.get(chest.id)!;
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
    for (const plant of this.sim.state.plants) {
      if (!this.plants.has(plant.id)) {
        const sapling = mesh(
          new THREE.ConeGeometry(0.28, 0.65, 7),
          forestMaterial({ color: "#80ac53", roughness: 1 }),
        );
        this.locate(sapling, plant.position);
        sapling.position.y += 0.32;
        this.scene.add(sapling);
        this.plants.set(plant.id, sapling);
      }
      this.plants.get(plant.id)!.visible =
        this.sim.state.elapsed - plant.plantedAt < 360;
    }
  }
}
