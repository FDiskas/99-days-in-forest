import type { Vec2 } from "../domain/types";
/** Higher follows closer, lower hides more of the jumps between network messages. */
const STIFFNESS = 18;
/** A goal further away than this was moved by the rules, for example at dawn. */
const TELEPORT_DISTANCE = 6;
/**
 * Follows a goal that arrives in small jumps. The speed changes gradually too
 * (critically damped spring), so a camera can ride along without shaking.
 */
export class SmoothFollow {
  private velocity: Vec2 = { x: 0, z: 0 };
  position: Vec2;
  constructor(start: Vec2) {
    this.position = { ...start };
  }
  get speed() {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }
  update(goal: Vec2, dt: number) {
    const gap = Math.hypot(goal.x - this.position.x, goal.z - this.position.z);
    if (gap > TELEPORT_DISTANCE) {
      this.position = { ...goal };
      this.velocity = { x: 0, z: 0 };
      return;
    }
    const x = this.axis("x", goal, dt);
    const z = this.axis("z", goal, dt);
    this.position = { x: x.position, z: z.position };
    this.velocity = { x: x.velocity, z: z.velocity };
  }
  /** Exact solution for one time step, so it is stable for every frame time. */
  private axis(name: keyof Vec2, goal: Vec2, dt: number) {
    const offset = this.position[name] - goal[name];
    const drive = this.velocity[name] + STIFFNESS * offset;
    const decay = Math.exp(-STIFFNESS * dt);
    return {
      position: goal[name] + (offset + drive * dt) * decay,
      velocity: (this.velocity[name] - STIFFNESS * drive * dt) * decay,
    };
  }
}
