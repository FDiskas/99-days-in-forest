import type { Simulation } from "./simulation";
import type { Player, StructureKind, Target } from "./types";
/** A target by name. Only this small form travels to another computer. */
export type PlaceKind = "fire" | "table" | "grinder";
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
    | "craft"
    | "build"
    | "dismantle";
  target?: TargetRef;
  /** What to craft, to build or to drop. */
  item?: StructureKind;
};
export function refTo(target: Target): TargetRef {
  switch (target.kind) {
    case "fire":
    case "table":
    case "grinder":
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
  { kind, target, item }: Omit<Action, "target"> & { target: Target | null },
  player: Player = sim.state.player,
) {
  switch (kind) {
    case "interact":
      return sim.interact(target, player);
    case "attack":
      return sim.attack(target, player);
    case "feed":
      return sim.feedFire(player);
    case "plant":
      return sim.plant(player);
    case "drop":
      return item ? sim.workshop.drop(item, player) : sim.dropSelected(player);
    case "craft":
      return item && sim.workshop.craft(item, player);
    case "build":
      return item && sim.workshop.build(item, player);
    case "dismantle":
      return (
        target?.kind === "structure" &&
        sim.workshop.dismantle(target.structure, player)
      );
  }
}
