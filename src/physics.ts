import RAPIER from "@dimforge/rapier3d-compat";
import type {
  Collider,
  KinematicCharacterController,
  RigidBody,
  World,
} from "@dimforge/rapier3d-compat";
import { CLIMB_SPEED, JUMP_HEIGHT, WORLD_RADIUS } from "./domain/constants";
import { placeIn, solidsOf } from "./domain/landmarks";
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
  RADIO,
  TABLE,
  TOWER_HALF,
  TOWER_HEIGHT,
  towerBox,
  type Box,
} from "./domain/structures";
import { isGateOpen } from "./domain/gates";
import type { Landmark, Structure, Tree, Vec2 } from "./domain/types";
import { terrainData } from "./render/terrain-data";
const HALF_HEIGHT = 0.58,
  PLAYER_RADIUS = 0.34,
  CENTER = HALF_HEIGHT + PLAYER_RADIUS;
const TABLE_HEIGHT = 0.95;
const FENCE_THICKNESS = 0.16;
/** The longest pickets are a little higher than the fence. Feet stand on their tips. */
const PICKET_UNEVENNESS = 0.05;
/** The top of a fence follows the ground in steps, like its pickets. */
const FENCE_STEPS = 6;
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
const GRAVITY = 9.81;
const FASTEST_FALL = 18;
const JUMP_SPEED = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
/** A jump still works this long after the feet have left the ground, in seconds. */
const LATE_JUMP = 0.1;
/** A jump that is asked for this long before the landing starts with the landing. */
const EARLY_JUMP = 0.12;
const GROUND_SNAP = 0.55;
/** A solid box that stands on the ground, `lift` metres above its middle. */
type Block = Box & { height: number; lift?: number };
type Solid = { box: Box; top: number; blocks: Block[] };
function fenceSolid(
  { position, yaw }: Structure,
  heightOf: (place: Vec2) => number,
): Solid {
  const halfDepth = FENCE_THICKNESS / 2;
  const halfWidth = FENCE_LENGTH / FENCE_STEPS / 2;
  const blocks = Array.from({ length: FENCE_STEPS }, (_, i) => {
    const across = (i + 0.5) * halfWidth * 2 - FENCE_LENGTH / 2;
    const place = towards(position, yaw + Math.PI / 2, across);
    const rise = heightOf(place) - heightOf(position);
    const height = FENCE_HEIGHT + PICKET_UNEVENNESS + rise;
    return { position: place, yaw, halfWidth, halfDepth, height };
  });
  const box = { position, yaw, halfWidth: FENCE_LENGTH / 2, halfDepth };
  return { box, top: FENCE_HEIGHT, blocks };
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
  private sinceGround = 0;
  private sinceJumpWish = Infinity;
  private isJumping = false;
  constructor(private sim: Simulation) {
    this.world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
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
    this.controller.enableSnapToGround(GROUND_SNAP);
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
    for (const landmark of sim.world.landmarks) this.addLandmark(landmark);
    this.syncTrees();
    this.syncStructures();
    this.world.step();
  }
  private addLandmark(landmark: Landmark) {
    const { position, yaw } = landmark;
    for (const { across, along, ...size } of solidsOf(landmark)) {
      const block = {
        ...size,
        yaw,
        position: placeIn(landmark, across, along),
      };
      this.addBlock(block, { ...block, position });
    }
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
    const solids = new Map([["radio", furnitureSolid(RADIO)]]);
    for (const structure of structures) {
      if (isFencing(structure))
        solids.set(
          structure.id,
          fenceSolid(structure, (place) => this.heightOf(place)),
        );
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
  /** Jumps as soon as the feet are on the ground, if that is very soon. */
  jump() {
    this.sinceJumpWish = 0;
  }
  get isAirborne() {
    return this.sinceGround > LATE_JUMP;
  }
  private leaveGround() {
    this.velocityY = JUMP_SPEED;
    this.isJumping = true;
    this.sinceJumpWish = this.sinceGround = Infinity;
    this.controller.disableSnapToGround();
  }
  private land() {
    this.velocityY = this.sinceGround = 0;
    if (!this.isJumping) return;
    this.isJumping = false;
    this.controller.enableSnapToGround(GROUND_SNAP);
  }
  step(move: Vec2, dt: number) {
    this.swingGates();
    this.sinceGround += dt;
    this.sinceJumpWish += dt;
    const t = this.body.translation();
    const target = bound(
      { x: t.x + move.x, z: t.z + move.z },
      WORLD_RADIUS - 2,
    );
    this.velocityY = Math.max(-FASTEST_FALL, this.velocityY - GRAVITY * dt);
    const canJump = !this.isJumping && this.sinceGround <= LATE_JUMP;
    if (canJump && this.sinceJumpWish <= EARLY_JUMP) this.leaveGround();
    const ladder = this.ladderAt(t);
    if (ladder) this.climb(ladder, move);
    this.controller.computeColliderMovement(this.collider, {
      x: target.x - t.x,
      y: this.velocityY * dt,
      z: target.z - t.z,
    });
    const m = this.controller.computedMovement();
    const next = { x: t.x + m.x, y: t.y + m.y, z: t.z + m.z };
    const isRising = this.isJumping && this.velocityY > 0;
    const lowest = this.heightOf(next) + CENTER - 0.2;
    const isBelowGround = next.y < lowest;
    if (isBelowGround) next.y = lowest;
    if (!isRising && (isBelowGround || this.controller.computedGrounded()))
      this.land();
    this.body.setNextKinematicTranslation(next);
    this.world.timestep = dt;
    this.world.step();
    const altitude = next.y - CENTER - this.heightOf(next);
    this.sim.move({
      x: next.x,
      z: next.z,
      altitude:
        this.isJumping || altitude > LOWEST_ALTITUDE
          ? Math.max(0, altitude)
          : 0,
    });
  }
  teleport(position: Vec2, groundY: number) {
    this.body.setTranslation(
      { x: position.x, y: groundY + CENTER + 0.1, z: position.z },
      true,
    );
    this.land();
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
