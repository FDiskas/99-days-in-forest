import * as THREE from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { PLANKS_PER_LOG, TABLE_LOGS } from "../../domain/constants";
import { heightAt } from "../../domain/math";
import type { Simulation } from "../../domain/simulation";
import {
  GRINDER,
  isTableBuilt,
  RADIO,
  STRUCTURE_KINDS,
  TABLE,
  type Place,
} from "../../domain/structures";
import type { Structure, StructureKind, Vec2 } from "../../domain/types";
import { Crates } from "./crates";
import { Gates } from "./gates";
import { pbr } from "../assets";
import type { FlameLights } from "../flame-lights";
import { forestMaterial } from "../materials";
import {
  bellModel,
  BLADE_HEIGHT,
  crateModel,
  fenceModel,
  flatGround,
  GATE_HINGE,
  gateFrameModel,
  gateLeafModel,
  grinderModel,
  radioStandModel,
  tableModel,
  torchModel,
  towerModel,
  trapModel,
  type LocalGround,
  type Model,
} from "./models";
import { RadioView } from "./radio-view";
import { board, pole } from "./timber";
import { Torches, type TorchFrame } from "./torches";
import { createWoodTexture } from "./wood-texture";
const BLADE_RADIUS = 0.34;
const BLADE_TEETH = 28;
const BLADE_SPEED = 34;
const SAW_SECONDS = 1.1;
/** Logs lie in the blueprint as a pyramid with this many in its lowest row. */
const PILE_WIDTH = 5;
const PILE_CAPACITY = (PILE_WIDTH * (PILE_WIDTH + 1)) / 2;
const LOG_RADIUS = 0.115;
const SHOWN_BOARDS = 14;
const BOARDS_IN_ROW = 2;
const BLUEPRINT = { color: "#8cc8ff", opacity: 0.24 } as const;
const GOOD_PLACE = { color: "#8dff9a", opacity: 0.32 } as const;
const BAD_PLACE = { color: "#ff5a48", opacity: 0.34 } as const;
/** The parts of a structure. Those with a hinge can turn around it. */
type Part = { model: Model; hinge?: number };
function createParts(kind: StructureKind, ground: LocalGround): Part[] {
  switch (kind) {
    case "fence":
      return [{ model: fenceModel(ground) }];
    case "torch":
      return [{ model: torchModel() }];
    case "tower":
      return [{ model: towerModel() }];
    case "trap":
      return [{ model: trapModel() }];
    case "bell":
      return [{ model: bellModel() }];
    case "gate":
      return [
        { model: gateFrameModel(ground) },
        { model: gateLeafModel(-1, ground), hinge: -GATE_HINGE },
        { model: gateLeafModel(1, ground), hinge: GATE_HINGE },
      ];
  }
}
const ghostMaterial = ({
  color,
  opacity,
}: {
  color: string;
  opacity: number;
}) =>
  new MeshBasicNodeMaterial({
    color,
    opacity,
    transparent: true,
    depthWrite: false,
  });
function solid(geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
function bladeGeometry() {
  const outline = Array.from({ length: BLADE_TEETH * 2 }, (_, i) => {
    const angle = (i / BLADE_TEETH) * Math.PI;
    const radius = i % 2 ? BLADE_RADIUS : BLADE_RADIUS - 0.03;
    return new THREE.Vector2(
      Math.cos(angle) * radius,
      Math.sin(angle) * radius,
    );
  });
  return new THREE.ExtrudeGeometry(new THREE.Shape(outline), {
    depth: 0.012,
    bevelEnabled: false,
  }).translate(0, 0, -0.006);
}
/** The flame burns right above the head of its torch, so this shadow would be a large disc. */
function dropHeadShadow(torch: THREE.Object3D, head: THREE.Material) {
  torch.traverse((mesh) => {
    if (mesh instanceof THREE.Mesh && mesh.material === head)
      mesh.castShadow = false;
  });
}
/** The rows of a pyramid, from the lowest log to the top. */
function logPile() {
  return Array.from({ length: PILE_WIDTH }, (_, row) =>
    Array.from({ length: PILE_WIDTH - row }, (_, i) => ({
      x: (i - (PILE_WIDTH - row - 1) / 2) * LOG_RADIUS * 2.05,
      y: LOG_RADIUS + row * LOG_RADIUS * 1.75,
    })),
  ).flat();
}
/** The workshop next to the fire, everything built, and the preview of the next thing. */
export class StructuresView {
  private readonly materials = {
    wood: forestMaterial({ map: createWoodTexture(), roughness: 0.88 }),
    log: forestMaterial({ ...pbr("bark"), color: "#90623b", roughness: 1 }),
    dark: forestMaterial({ color: "#2b221b", roughness: 1 }),
    metal: forestMaterial({
      color: "#9aa3a5",
      metalness: 0.7,
      roughness: 0.42,
    }),
  };
  private readonly ghosts = {
    blueprint: ghostMaterial(BLUEPRINT),
    good: ghostMaterial(GOOD_PLACE),
    bad: ghostMaterial(BAD_PLACE),
  };
  private readonly built = new Map<string, THREE.Group>();
  private readonly previews: Record<StructureKind, THREE.Group>;
  private readonly blueprint = new THREE.Group();
  private readonly workshop = new THREE.Group();
  private readonly logs: THREE.Mesh[];
  private readonly boards: THREE.Mesh[];
  private readonly blade: THREE.Mesh;
  private readonly torches: Torches;
  private readonly gates = new Gates();
  private readonly crates: Crates;
  private readonly radio: RadioView;
  private sinceSaw = Infinity;
  constructor(
    private readonly scene: THREE.Scene,
    private readonly sim: Simulation,
    flames: FlameLights,
  ) {
    this.torches = new Torches(scene, flames, (position) =>
      this.height(position),
    );
    this.crates = new Crates(scene, this.dressed(crateModel()), {
      locate: (object, place) => this.locate(object, place),
      groundAround: (place) => this.groundAround(place),
    });
    this.blade = solid(bladeGeometry(), this.materials.metal);
    this.blade.position.y = BLADE_HEIGHT + 0.02;
    this.blade.rotation.y = Math.PI / 2;
    this.logs = this.createLogs();
    this.boards = this.createBoards();
    this.buildWorkshop();
    this.radio = new RadioView(this.dressed(radioStandModel()));
    this.locate(this.radio.object, RADIO);
    scene.add(this.radio.object);
    this.previews = this.createPreviews();
    this.sync();
  }
  private height({ x, z }: Vec2) {
    return heightAt(x, z, this.sim.state.seed);
  }
  private locate(object: THREE.Object3D, { position, yaw }: Place) {
    object.position.set(position.x, this.height(position), position.z);
    object.rotation.y = yaw;
  }
  private dressed(model: Model, ghost?: THREE.Material) {
    const group = new THREE.Group();
    for (const [name, geometry] of Object.entries(model)) {
      const material = this.materials[name as keyof Model];
      const mesh = solid(geometry, ghost ?? material);
      if (ghost) mesh.castShadow = mesh.receiveShadow = false;
      group.add(mesh);
    }
    return group;
  }
  private assembled(
    kind: StructureKind,
    ground: LocalGround,
    ghost?: THREE.Material,
  ) {
    const group = new THREE.Group();
    for (const { model, hinge } of createParts(kind, ground)) {
      const part = this.dressed(model, ghost);
      part.position.x = hinge ?? 0;
      part.userData.isLeaf = hinge !== undefined;
      group.add(part);
    }
    return group;
  }
  private createLogs() {
    return logPile().map(({ x, y }) => {
      const log = solid(
        pole([LOG_RADIUS, 0.85], { at: [0, 0, 0], turn: [Math.PI / 2, 0, 0] }),
        this.materials.log,
      );
      log.position.set(x, y, 0);
      return log;
    });
  }
  /** The stock of planks lies behind the table. */
  private createBoards() {
    const geometry = board({ size: [1.7, 0.045, 0.2], at: [0, 0, 0] });
    return Array.from({ length: SHOWN_BOARDS }, (_, i) => {
      const plank = solid(geometry, this.materials.wood);
      const row = Math.floor(i / BOARDS_IN_ROW);
      plank.position.set(
        0.04 * Math.sin(i * 7.1),
        0.05 + row * 0.052,
        -0.85 - (i % BOARDS_IN_ROW) * 0.23,
      );
      plank.rotation.y = 0.04 * Math.sin(i * 4.3);
      return plank;
    });
  }
  private buildWorkshop() {
    const { blueprint } = this.ghosts;
    const places = [
      { place: TABLE, create: tableModel, extras: this.boards },
      { place: GRINDER, create: grinderModel, extras: [this.blade] },
    ];
    for (const { place, create, extras } of places) {
      const real = this.dressed(create());
      real.add(...extras);
      this.locate(real, place);
      this.workshop.add(real);
      const ghost = this.dressed(create(), blueprint);
      this.locate(ghost, place);
      this.blueprint.add(ghost);
    }
    this.blueprint.children[0]!.add(...this.logs);
    this.scene.add(this.workshop, this.blueprint);
  }
  private createPreviews() {
    const previews = STRUCTURE_KINDS.map((kind) => {
      const group = this.assembled(kind, flatGround, this.ghosts.good);
      this.scene.add(group);
      return [kind, group] as const;
    });
    return Object.fromEntries(previews) as Record<StructureKind, THREE.Group>;
  }
  /** Everything stays visible while the shaders are prepared. Then only real things do. */
  prepare() {
    const { player } = this.sim.state;
    this.workshop.visible = this.blueprint.visible = true;
    this.radio.prepare();
    for (const kind of STRUCTURE_KINDS) {
      this.previews[kind].visible = true;
      this.locate(this.previews[kind], player);
    }
  }
  hideModels() {
    for (const kind of STRUCTURE_KINDS) this.previews[kind].visible = false;
    this.sync();
  }
  sawLog() {
    this.sinceSaw = 0;
  }
  sync() {
    const { state } = this.sim;
    const isBuilt = isTableBuilt(state);
    this.workshop.visible = isBuilt;
    this.blueprint.visible = !isBuilt;
    const thrown = Math.ceil((state.tableLogs / TABLE_LOGS) * PILE_CAPACITY);
    this.logs.forEach((log, i) => (log.visible = i < thrown));
    const shown = Math.ceil(state.planks / PLANKS_PER_LOG);
    this.boards.forEach((plank, i) => (plank.visible = i < shown));
    this.syncBuilt(state.structures);
    this.crates.sync(state.crates);
    this.radio.sync(state);
  }
  private syncBuilt(structures: Structure[]) {
    const ids = new Set(structures.map(({ id }) => id));
    for (const [id, group] of this.built) {
      if (ids.has(id)) continue;
      group.removeFromParent();
      group.traverse((mesh) => {
        if (mesh instanceof THREE.Mesh) mesh.geometry.dispose();
      });
      this.gates.remove(id);
      this.built.delete(id);
    }
    for (const structure of structures)
      if (!this.built.has(structure.id)) this.addBuilt(structure);
  }
  private groundAround({ position, yaw }: Place): LocalGround {
    const middle = this.height(position);
    return (across, along) =>
      this.height({
        x: position.x + Math.cos(yaw) * across + Math.sin(yaw) * along,
        z: position.z - Math.sin(yaw) * across + Math.cos(yaw) * along,
      }) - middle;
  }
  private addBuilt(structure: Structure) {
    const group = this.assembled(structure.kind, this.groundAround(structure));
    if (structure.kind === "torch") dropHeadShadow(group, this.materials.dark);
    if (structure.kind === "gate")
      this.gates.add(
        structure,
        group.children.filter(({ userData }) => userData.isLeaf),
      );
    this.locate(group, structure);
    this.scene.add(group);
    this.built.set(structure.id, group);
  }
  update(frame: TorchFrame) {
    this.torches.update(this.sim.state.structures, frame);
    this.gates.update(this.sim.state, frame.dt);
    this.sinceSaw += frame.dt;
    if (this.sinceSaw < SAW_SECONDS)
      this.blade.rotation.z -=
        BLADE_SPEED * (1 - this.sinceSaw / SAW_SECONDS) * frame.dt;
    this.showPreview();
  }
  private showPreview() {
    const { player } = this.sim.state;
    const { kit, kits, slot, condition } = player;
    const isBuilding = slot === 4 && kits[kit] > 0 && condition === "up";
    for (const kind of STRUCTURE_KINDS)
      this.previews[kind].visible = isBuilding && kind === kit;
    if (!isBuilding) return;
    const { site, problem } = this.sim.workshop.preview(kit, player);
    const preview = this.previews[kit];
    this.locate(preview, site);
    preview.traverse((mesh) => {
      if (mesh instanceof THREE.Mesh)
        mesh.material = this.ghosts[problem ? "bad" : "good"];
    });
  }
}
