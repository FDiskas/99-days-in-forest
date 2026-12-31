import type { Simulation } from "../domain/simulation";
import { isTableBuilt } from "../domain/structures";
import { fuelIndex } from "../domain/rules";
import { canCall, isRadioWhole } from "../domain/story";
import type { ResourceKind, StructureKind, Target } from "../domain/types";
/** What the buttons on the screen can do at this moment. */
export type TouchActions = {
  /** The word on the button for the thing ahead, or null without such a thing. */
  interact: string | null;
  /** The fuel that the next touch throws into the fire. */
  feed: ResourceKind | null;
  plant: boolean;
  drop: boolean;
  dismantle: boolean;
  /** Spears that the player can throw. */
  javelins: number;
  /** What the large button uses. An open bag leaves no hand for it. */
  tool: "axe" | "spear" | StructureKind | null;
};
function verbFor(target: Target | null, { state }: Simulation) {
  const hasLogs = state.player.inventory.includes("log");
  switch (target?.kind) {
    case "table":
      if (isTableBuilt(state)) return "Gaminti";
      return hasLogs ? "Įmesti" : null;
    case "grinder":
      return hasLogs ? "Įmesti" : null;
    case "radio":
      if (canCall(state)) return "Kviesti";
      return !isRadioWhole(state) && state.player.inventory.includes("part")
        ? "Įdėti"
        : null;
    case "chest":
      return state.openedChests.includes(target.chest.id)
        ? "Paimti"
        : "Atidaryti";
    case "resource":
    case "crate":
      return "Paimti";
    case "companion":
      return "Padėti";
    default:
      return null;
  }
}
function toolInHand({ state: { player } }: Simulation): TouchActions["tool"] {
  if (player.slot === 1) return "axe";
  if (player.slot === 2) return player.spear ? "spear" : null;
  return player.slot === 4 && player.kits[player.kit] ? player.kit : null;
}
export function touchActions(sim: Simulation): TouchActions {
  const { player } = sim.state;
  if (player.condition !== "up")
    return {
      interact: null,
      feed: null,
      plant: false,
      drop: false,
      dismantle: false,
      javelins: 0,
      tool: null,
    };
  const { inventory, slot, kits, kit, javelins } = player;
  const target = sim.target();
  return {
    interact: verbFor(target, sim),
    feed: sim.feedingProblem(player)
      ? null
      : (inventory[fuelIndex(player)] ?? null),
    plant: inventory.includes("seed") && !sim.previewSeed(player).problem,
    drop: (slot === 3 && inventory.length > 0) || (slot === 4 && kits[kit] > 0),
    dismantle: target?.kind === "structure",
    javelins,
    tool: toolInHand(sim),
  };
}
