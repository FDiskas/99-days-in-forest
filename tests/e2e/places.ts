import { polar, towards } from "../../src/domain/math";
import { createState } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import type { Place } from "../../src/domain/structures";
import type { StructureKind } from "../../src/domain/types";
export const SEED = 18321;
/** Where a player stands to use the table or the saw. */
export const placeBefore = ({ position, yaw }: Place): Place => ({
  position: towards(position, yaw, 1.9),
  yaw: yaw + Math.PI,
});
/** A place around the camp where the kit fits, found with the rules of the game. */
export function freePlace(
  kind: StructureKind,
  distance: number,
  turn = 0,
): Place {
  const state = createState(SEED);
  state.enemies = [];
  const { workshop } = new Simulation(SEED, state);
  const { player } = state;
  for (let angle = 0; angle < Math.PI * 2; angle += 0.05) {
    player.position = polar(distance, angle);
    player.yaw = angle + turn;
    if (!workshop.preview(kind, player).problem)
      return { position: player.position, yaw: player.yaw };
  }
  throw new Error("No free place");
}
/** A place at this distance from the fire where the ground ahead accepts a seed. */
export function freeSeedPlace(distance: number): Place {
  const sim = new Simulation(SEED);
  const { player } = sim.state;
  for (let angle = 0; angle < Math.PI * 2; angle += 0.05) {
    player.position = polar(distance, angle);
    player.yaw = angle;
    if (!sim.previewSeed(player).problem)
      return { position: player.position, yaw: player.yaw };
  }
  throw new Error("No free place");
}
