import type { Object3D } from "three";
import { isGateOpen } from "../../domain/gates";
import { clamp, distance } from "../../domain/math";
import { standingPlayers } from "../../domain/players";
import { insideOut } from "../../domain/structures";
import type { State, Structure } from "../../domain/types";
const SWING_SECONDS = 0.38;
const OPEN_ANGLE = 1.65;
type Gate = {
  structure: Structure;
  /** The left leaf and the right leaf. */
  leaves: Object3D[];
  /** 0 closed, 1 open. */
  swing: number;
  /** The leaves turn away from the player: 1 to the back of the gate, -1 to its front. */
  direction: 1 | -1;
};
const easeInOut = (share: number) => share * share * (3 - 2 * share);
/** Turns the leaves of every gate the way the rules say. */
export class Gates {
  private readonly gates = new Map<string, Gate>();
  add(structure: Structure, leaves: Object3D[]) {
    this.gates.set(structure.id, { structure, leaves, swing: 0, direction: 1 });
  }
  remove(id: string) {
    this.gates.delete(id);
  }
  update(state: State, dt: number) {
    for (const gate of this.gates.values()) {
      const isOpen = isGateOpen(gate.structure, state);
      if (isOpen && !gate.swing) gate.direction = awayFromPlayer(gate, state);
      const step = (isOpen ? dt : -dt) / SWING_SECONDS;
      gate.swing = clamp(gate.swing + step, 0, 1);
      const angle = easeInOut(gate.swing) * OPEN_ANGLE * gate.direction;
      const [left, right] = gate.leaves;
      left!.rotation.y = angle;
      right!.rotation.y = -angle;
    }
  }
}
function awayFromPlayer({ structure }: Gate, state: State) {
  const [nearest] = standingPlayers(state).sort(
    (a, b) =>
      distance(a.position, structure.position) -
      distance(b.position, structure.position),
  );
  const isInFront =
    !!nearest && insideOut(structure, nearest.position).along > 0;
  return isInFront ? 1 : -1;
}
