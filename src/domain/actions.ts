import type { Simulation } from "./simulation";
import { isStructureKind } from "./structures";
import type { Gesture, Player, RecipeKind, Target } from "./types";
/** A target by name. Only this small form travels to another computer. */
export type PlaceKind = "fire" | "table" | "grinder" | "radio";
export type TargetRef =
  | { kind: PlaceKind }
  | { kind: Exclude<Target["kind"], PlaceKind>; id: string };
export type Action = {
  kind:
    | "interact"
    | "feed"
    | "plant"
    | "drop"
    | "attack"
    | "throw"
    | "gesture"
    | "craft"
    | "build"
    | "dismantle";
  target?: TargetRef;
  /** What to craft, to build or to drop. */
  item?: RecipeKind;
  gesture?: Gesture;
};
export function refTo(target: Target): TargetRef {
  switch (target.kind) {
    case "fire":
    case "table":
    case "grinder":
    case "radio":
      return { kind: target.kind };
    case "structure":
      return { kind: "structure", id: target.structure.id };
    case "crate":
      return { kind: "crate", id: target.crate.id };
    case "tree":
      return { kind: "tree", id: target.tree.id };
    case "resource":
      return { kind: "resource", id: target.resource.id };
    case "chest":
      return { kind: "chest", id: target.chest.id };
    case "enemy":
      return { kind: "enemy", id: target.enemy.id };
    case "companion":
      return { kind: "companion", id: target.player.id };
  }
}
/** Does what a player asked for. Every player of a shared game goes through here. */
export function perform(
  sim: Simulation,
  request: Omit<Action, "target"> & { target: Target | null },
  player: Player = sim.state.player,
) {
  const { kind, target, item, gesture } = request;
  const structure = item && isStructureKind(item) ? item : null;
  switch (kind) {
    case "interact":
      return sim.interact(target, player);
    case "attack":
      return sim.attack(target, player);
    case "throw":
      return sim.throwJavelin(player);
    case "gesture":
      return gesture && sim.gesture(gesture, player);
    case "feed":
      return sim.feedFire(player);
    case "plant":
      return sim.plant(player);
    case "drop":
      return structure
        ? sim.workshop.drop(structure, player)
        : sim.dropSelected(player);
    case "craft":
      return item && sim.workshop.craft(item, player);
    case "build":
      return structure && sim.workshop.build(structure, player);
    case "dismantle":
      return (
        target?.kind === "structure" &&
        sim.workshop.dismantle(target.structure, player)
      );
  }
}
