import RAPIER from "@dimforge/rapier3d-compat";
import type {
  Collider,
  KinematicCharacterController,
  RigidBody,
  World,
} from "@dimforge/rapier3d-compat";
import { WORLD_RADIUS } from "./domain/constants";
import { bound, heightAt } from "./domain/math";
import type { Simulation } from "./domain/simulation";
import type { Tree, Vec2 } from "./domain/types";
import { terrainData } from "./render/terrain-data";
const HALF_HEIGHT = 0.58,
  PLAYER_RADIUS = 0.34,
  CENTER = HALF_HEIGHT + PLAYER_RADIUS;
export class Physics {
  private world: World;
  private body: RigidBody;
  private collider: Collider;
  private controller: KinematicCharacterController;
  private treeColliders = new Map<string, Collider>();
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
        heightAt(p.x, p.z, sim.state.seed) + CENTER + 0.1,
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
    this.world.step();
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
  step(move: Vec2, dt: number) {
    const t = this.body.translation();
    const target = bound(
      { x: t.x + move.x, z: t.z + move.z },
      WORLD_RADIUS - 2,
    );
    this.velocityY = Math.max(-18, this.velocityY - 9.81 * dt);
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
    this.sim.move({ x: next.x, z: next.z });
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
