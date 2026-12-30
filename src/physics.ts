import RAPIER from "@dimforge/rapier3d-compat";
import type {
  Collider,
  KinematicCharacterController,
  RigidBody,
  World,
} from "@dimforge/rapier3d-compat";
import { CLIMB_SPEED, WORLD_RADIUS } from "./domain/constants";
import { bound, heightAt, towards } from "./domain/math";
import type { Simulation } from "./domain/simulation";
import {
  FENCE_HEIGHT,
  FENCE_LENGTH,
  GRINDER,
  insideOut,
  isFencing,
  isInside,
  isTableBuilt,
  TABLE,
  TOWER_HALF,
  TOWER_HEIGHT,
  towerBox,
  type Box,
} from "./domain/structures";
import { isGateOpen } from "./domain/gates";
import type { Structure, Tree, Vec2 } from "./domain/types";
import { terrainData } from "./render/terrain-data";
const HALF_HEIGHT = 0.58,
  PLAYER_RADIUS = 0.34,
  CENTER = HALF_HEIGHT + PLAYER_RADIUS;
const TABLE_HEIGHT = 0.95;
const FENCE_THICKNESS = 0.16;
/** Walls start this far below the ground, so that no slope leaves a gap. */
const FOUNDATION = 1.5;
const RAIL_HEIGHT = 1;
const RAIL_THICKNESS = 0.08;
/** The way from the ladder to the platform is this wide. */
const LADDER_OPENING = 1.3;
const LADDER_DEPTH = 0.85;
/** The player must push towards the ladder at least this directly. */
const CLIMB_DIRECTION = 0.3;
const SLIDE_SPEED = 3;
/** Lower steps are uneven ground and not a height. */
const LOWEST_ALTITUDE = 0.35;
/** A solid box that stands on the ground, `lift` metres above its middle. */
type Block = Box & { height: number; lift?: number };
type Solid = { box: Box; top: number; blocks: Block[] };
function fenceSolid({ position, yaw }: Structure): Solid {
  const box = {
    position,
    yaw,
    halfWidth: FENCE_LENGTH / 2,
    halfDepth: FENCE_THICKNESS / 2,
  };
  return { box, top: FENCE_HEIGHT, blocks: [{ ...box, height: FENCE_HEIGHT }] };
}
/** A closed base with rails around the platform. The ladder side has an opening. */
function towerSolid(tower: Structure): Solid {
  const { position, yaw } = tower;
  const box = towerBox(tower);
  const rail = (across: number, along: number, halfWidth: number): Block => ({
    position: towards(towards(position, yaw + Math.PI / 2, across), yaw, along),
    yaw: across && !along ? yaw + Math.PI / 2 : yaw,
    halfWidth,
    halfDepth: RAIL_THICKNESS / 2,
    height: RAIL_HEIGHT,
    lift: TOWER_HEIGHT,
  });
  const cheek = (TOWER_HALF - LADDER_OPENING / 2) / 2;
  const cheekAcross = TOWER_HALF - cheek;
  return {
    box,
    top: TOWER_HEIGHT,
    blocks: [
      { ...box, height: TOWER_HEIGHT },
      rail(0, -TOWER_HALF, TOWER_HALF),
      rail(-TOWER_HALF, 0, TOWER_HALF),
      rail(TOWER_HALF, 0, TOWER_HALF),
      rail(-cheekAcross, TOWER_HALF, cheek),
      rail(cheekAcross, TOWER_HALF, cheek),
    ],
  };
}
const furnitureSolid = (box: Box): Solid => ({
  box,
  top: TABLE_HEIGHT,
  blocks: [{ ...box, height: TABLE_HEIGHT }],
});
export class Physics {
  private world: World;
  private body: RigidBody;
  private collider: Collider;
  private controller: KinematicCharacterController;
  private treeColliders = new Map<string, Collider>();
  private solidColliders = new Map<string, Collider[]>();
  private velocityY = 0;
  constructor(private sim: Simulation) {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const data = terrainData(sim.state.seed);
    this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(data.positions, data.indices),
    );
    const p = sim.state.player.position;
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        p.x,
        this.heightOf(p) + sim.state.player.altitude + CENTER + 0.1,
        p.z,
      ),
    );
    this.collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(HALF_HEIGHT, PLAYER_RADIUS),
      this.body,
    );
    this.controller = this.world.createCharacterController(0.035);
    this.controller.setMaxSlopeClimbAngle(Math.PI * 0.43);
    this.controller.enableAutostep(0.45, 0.2, false);
    this.controller.enableSnapToGround(0.55);
    for (const chest of sim.world.chests) {
      const p = chest.position;
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.68, 0.4, 0.43).setTranslation(
          p.x,
          heightAt(p.x, p.z, sim.state.seed) + 0.4,
          p.z,
        ),
      );
    }
    this.syncTrees();
    this.syncStructures();
    this.world.step();
  }
  private heightOf({ x, z }: Vec2) {
    return heightAt(x, z, this.sim.state.seed);
  }
  static async init(sim: Simulation) {
    await RAPIER.init();
    return new Physics(sim);
  }
  private addTree(tree: Tree) {
    const { x, z } = tree.position;
    const y = heightAt(x, z, this.sim.state.seed);
    const c = this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(
        2.4 * tree.scale,
        0.37 * tree.scale,
      ).setTranslation(x, y + 2.4 * tree.scale, z),
    );
    this.treeColliders.set(tree.id, c);
  }
  syncTrees() {
    for (const tree of this.sim.world.trees) {
      const current = this.treeColliders.get(tree.id);
      if (this.sim.treeAlive(tree)) {
        if (!current) this.addTree(tree);
      } else if (current) {
        this.world.removeCollider(current, false);
        this.treeColliders.delete(tree.id);
      }
    }
  }
  /** Adds what was built and removes what was taken away. */
  syncStructures() {
    const solids = this.solids();
    for (const [id, colliders] of this.solidColliders) {
      if (solids.has(id)) continue;
      for (const collider of colliders)
        this.world.removeCollider(collider, false);
      this.solidColliders.delete(id);
    }
    for (const [id, solid] of solids)
      if (!this.solidColliders.has(id) && !this.isPlayerInside(solid))
        this.solidColliders.set(
          id,
          solid.blocks.map((block) => this.addBlock(block, solid.box)),
        );
  }
  private solids() {
    const { structures } = this.sim.state;
    const solids = new Map<string, Solid>();
    for (const structure of structures) {
      if (isFencing(structure)) solids.set(structure.id, fenceSolid(structure));
      if (structure.kind === "tower")
        solids.set(structure.id, towerSolid(structure));
    }
    if (isTableBuilt(this.sim.state)) {
      solids.set("table", furnitureSolid(TABLE));
      solids.set("grinder", furnitureSolid(GRINDER));
    }
    return solids;
  }
  /** A body that a new collider encloses could never leave it. */
  private isPlayerInside({ box, top }: Solid) {
    const { position } = this.sim.state.player;
    const isBelowTop =
      this.groundY < this.heightOf(box.position) + top - PLAYER_RADIUS;
    return isBelowTop && isInside(box, position, PLAYER_RADIUS);
  }
  private addBlock(
    { position, yaw, halfWidth, halfDepth, height, lift }: Block,
    base: Box,
  ) {
    const bottom = lift ?? -FOUNDATION;
    const halfHeight = ((lift ?? 0) + height - bottom) / 2;
    return this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfWidth, halfHeight, halfDepth)
        .setTranslation(
          position.x,
          this.heightOf(base.position) + bottom + halfHeight,
          position.z,
        )
        .setRotation({
          x: 0,
          y: Math.sin(yaw / 2),
          z: 0,
          w: Math.cos(yaw / 2),
        }),
    );
  }
  /** An open gate stays in the world, but nothing touches it. */
  private swingGates() {
    const { state } = this.sim;
    for (const structure of state.structures) {
      if (structure.kind !== "gate") continue;
      const isClosed = !isGateOpen(structure, state);
      for (const collider of this.solidColliders.get(structure.id) ?? [])
        if (collider.isEnabled() !== isClosed) collider.setEnabled(isClosed);
    }
  }
  /** The tower whose ladder is right in front of the player. */
  private ladderAt(position: Vec2) {
    return this.sim.state.structures.find((tower) => {
      if (tower.kind !== "tower" || !this.solidColliders.has(tower.id))
        return false;
      const { across, along } = insideOut(tower, position);
      const isAtLadder =
        Math.abs(across) < LADDER_OPENING / 2 &&
        along > 0 &&
        along < TOWER_HALF + LADDER_DEPTH;
      const top = this.heightOf(tower.position) + TOWER_HEIGHT;
      return isAtLadder && this.groundY < top;
    });
  }
  /** Walking against a ladder goes up. Everything else on it slides down slowly. */
  private climb(tower: Structure, move: Vec2) {
    const { along } = insideOut(
      { position: { x: 0, z: 0 }, yaw: tower.yaw },
      move,
    );
    const isClimbing = -along > Math.hypot(move.x, move.z) * CLIMB_DIRECTION;
    this.velocityY = isClimbing
      ? CLIMB_SPEED
      : Math.max(-SLIDE_SPEED, this.velocityY);
  }
  step(move: Vec2, dt: number) {
    this.swingGates();
    const t = this.body.translation();
    const target = bound(
      { x: t.x + move.x, z: t.z + move.z },
      WORLD_RADIUS - 2,
    );
    this.velocityY = Math.max(-18, this.velocityY - 9.81 * dt);
    const ladder = this.ladderAt(t);
    if (ladder) this.climb(ladder, move);
    this.controller.computeColliderMovement(this.collider, {
      x: target.x - t.x,
      y: this.velocityY * dt,
      z: target.z - t.z,
    });
    const m = this.controller.computedMovement();
    const next = { x: t.x + m.x, y: t.y + m.y, z: t.z + m.z };
    if (this.controller.computedGrounded()) this.velocityY = 0;
    const min = heightAt(next.x, next.z, this.sim.state.seed) + CENTER - 0.2;
    if (next.y < min) next.y = min;
    this.body.setNextKinematicTranslation(next);
    this.world.timestep = dt;
    this.world.step();
    const altitude = next.y - CENTER - this.heightOf(next);
    this.sim.move({
      x: next.x,
      z: next.z,
      altitude: altitude > LOWEST_ALTITUDE ? altitude : 0,
    });
  }
  teleport(position: Vec2, groundY: number) {
    this.body.setTranslation(
      { x: position.x, y: groundY + CENTER + 0.1, z: position.z },
      true,
    );
    this.velocityY = 0;
    this.world.step();
    this.sim.move(position);
  }
  get groundY() {
    return this.body.translation().y - CENTER;
  }
  dispose() {
    this.world.free();
  }
}
