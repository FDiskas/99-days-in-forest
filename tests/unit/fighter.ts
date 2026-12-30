import { Simulation, strikingDistance } from "../../src/domain/simulation";
import { angleTo, distance, rng, towards } from "../../src/domain/math";
import { PLAYER_SPEED } from "../../src/domain/constants";
const TICK = 1 / 60;
const REACTION_SECONDS = 0.22;
export type Fighter = { dodgeChance: number; seed: number };
/**
 * A scripted player for balance checks. It closes in, swings on cooldown and
 * steps back from a share of the announced attacks.
 */
export function fight(sim: Simulation, { dodgeChance, seed }: Fighter) {
  const random = rng(seed);
  const reactions = new Map<string, boolean>();
  const { state } = sim;
  return (seconds: number) => {
    for (let t = 0; t < seconds && !state.dead; t += TICK) {
      sim.step(TICK);
      const player = state.player;
      const foes = state.enemies
        .filter((e) => e.hp > 0 && distance(e.position, player.position) < 30)
        .sort(
          (a, b) =>
            distance(a.position, player.position) -
            distance(b.position, player.position),
        );
      for (const foe of foes)
        if (foe.phase !== "windup") reactions.delete(foe.id);
      const threat = foes.find((e) => {
        if (e.phase !== "windup") return false;
        if (!reactions.has(e.id)) reactions.set(e.id, random() < dodgeChance);
        return reactions.get(e.id);
      });
      const foe = foes[0];
      if (!foe) continue;
      const range = distance(foe.position, player.position);
      const reach = strikingDistance(foe, player.slot);
      const canReact =
        threat && threat.phaseTime < 0.5 - REACTION_SECONDS + 0.2;
      const step = PLAYER_SPEED * TICK;
      if (threat && canReact)
        sim.move(
          towards(
            player.position,
            angleTo(threat.position, player.position),
            step,
          ),
        );
      else if (range > reach * 0.8)
        sim.move(
          towards(
            player.position,
            angleTo(player.position, foe.position),
            step,
          ),
        );
      if (range <= reach) sim.attack({ kind: "enemy", enemy: foe });
    }
  };
}
