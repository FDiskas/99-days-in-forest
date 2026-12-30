import { distance } from "../domain/math";
import type { Enemy, Vec2 } from "../domain/types";
/** Metres between two steps that are heard. */
const STRIDES: Record<Enemy["mode"], number> = {
  roam: 0.8,
  prowl: 1.2,
  track: 1.4,
  raid: 1.2,
  attack: 1.7,
  flee: 2,
};
/** Longer ways between two pictures are jumps of the rules and not steps. */
const LONGEST_MOVE = 4;
/**
 * Hears steps only where feet really moved. A body that stands, or that others
 * push to and fro on one spot, never gets a whole stride away from its last step.
 */
export class Footfalls {
  private lastSteps = new Map<string, Vec2>();
  /** The enemies that put a foot down since the last call. */
  listen(enemies: Enemy[]) {
    const steps = new Map<string, Vec2>();
    const stepping = enemies.filter(({ id, position, mode }) => {
      const last = this.lastSteps.get(id) ?? position;
      const moved = distance(last, position);
      const isStep = moved >= STRIDES[mode];
      steps.set(id, isStep ? { ...position } : { ...last });
      return isStep && moved < LONGEST_MOVE;
    });
    this.lastSteps = steps;
    return stepping;
  }
}
