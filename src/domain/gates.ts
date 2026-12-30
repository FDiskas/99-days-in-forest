import { CONFIG } from "../config";
import { standingPlayers } from "./players";
import { crosses, gapToPoint } from "./segments";
import { fenceLine, isFencing } from "./structures";
import type { State, Structure, Vec2 } from "./types";
type Camp = Pick<State, "structures" | "player" | "companions">;
/**
 * A gate has no state of its own: it is open while a player stands next to it.
 * Saves and messages between computers therefore never mention it.
 */
export const isGateOpen = (gate: Structure, state: Camp) =>
  gate.kind === "gate" &&
  standingPlayers(state).some(
    ({ position, altitude }) =>
      !altitude &&
      gapToPoint(position, fenceLine(gate)) <=
        CONFIG.structures.gateOpenDistance,
  );
export const openGates = (state: Camp) =>
  state.structures.filter((structure) => isGateOpen(structure, state));
/** A high fence or a closed gate hides what is behind it and stops every blow. */
export const isFenceBetween = (state: Camp, a: Vec2, b: Vec2) =>
  state.structures.some(
    (structure) =>
      isFencing(structure) &&
      crosses({ a, b }, fenceLine(structure)) &&
      !isGateOpen(structure, state),
  );
