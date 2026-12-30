import type { Simulation } from "./simulation";
import type { Player, Target } from "./types";
/** A target by name. Only this small form travels to another computer. */
export type TargetRef =
  { kind: "fire" } | { kind: Exclude<Target["kind"], "fire">; id: string };
export type Action = {
  kind: "interact" | "feed" | "plant" | "drop" | "attack";
  target?: TargetRef;
};
export function refTo(target: Target): TargetRef {
  switch (target.kind) {
    case "fire":
      return { kind: "fire" };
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
  { kind, target }: { kind: Action["kind"]; target: Target | null },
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
      return sim.dropSelected(player);
  }
}
