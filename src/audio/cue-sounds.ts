import type { EnemyCue, EnemyKind } from "../domain/types";
import type { Shot } from "./sound-bank";
type Throat = Record<"charge" | "windup" | "pain" | "death", Shot>;
const wolfThroat = (rate: number): Throat => ({
  charge: { name: "snarl", volume: 1, rate, reach: 7 },
  windup: { name: "snarl", volume: 0.75, rate: rate * 1.25, reach: 5 },
  pain: { name: "whimper", volume: 0.8, rate, reach: 5 },
  death: { name: "whimper", volume: 1, rate: rate * 0.7, reach: 5 },
});
const THROATS: Record<EnemyKind, Throat> = {
  wolf: wolfThroat(1),
  alpha: wolfThroat(0.8),
  bear: {
    charge: { name: "roar", volume: 1.2, reach: 11 },
    windup: { name: "roar", volume: 1, rate: 1.25, reach: 8 },
    pain: { name: "roar", volume: 0.8, rate: 1.45, reach: 6 },
    death: { name: "roar", volume: 1, rate: 0.7, reach: 7 },
  },
  human: {
    charge: { name: "shout", volume: 1, reach: 8 },
    windup: { name: "shout", volume: 0.7, rate: 1.2, reach: 5 },
    pain: { name: "shout", volume: 0.7, rate: 0.82, reach: 5 },
    death: { name: "shout", volume: 0.8, rate: 0.6, reach: 5 },
  },
};
/** Packs howl from more than 150 metres away and must still be heard as a warning. */
const HOWL_REACH = 62;
const flesh = (volume: number): Shot => ({ name: "flesh", volume, reach: 5 });
/** Translates a moment of the simulation into the sounds that it makes. */
export function soundsFor(cue: EnemyCue): Shot[] {
  const { position, enemyKind } = cue;
  const throat = THROATS[enemyKind];
  const at = (shot: Shot): Shot => ({ ...shot, position });
  switch (cue.kind) {
    case "howl":
      return [
        enemyKind === "human" || enemyKind === "bear"
          ? at({ ...throat.charge, reach: HOWL_REACH })
          : at({ name: "howl", volume: 1, reach: HOWL_REACH, echo: true }),
      ];
    case "charge":
      return [at(throat.charge)];
    case "windup":
      return [at(throat.windup)];
    case "miss":
      return enemyKind === "human"
        ? []
        : [at({ name: "bite", volume: 0.7, reach: 4 })];
    case "wound":
      return [at(flesh(0.8))];
    case "stagger":
      return [at(flesh(1)), at(throat.pain)];
    case "death":
      return [at(flesh(1.1)), at(throat.death)];
    case "playerHurt":
      return [
        { name: "flesh", volume: 1.1 },
        { name: "hurt", volume: 0.8 },
        ...(enemyKind === "human"
          ? []
          : [{ name: "bite", volume: 0.9 } as const]),
      ];
  }
}
