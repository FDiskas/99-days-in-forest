import { ENEMY_NAMES, RADIO_PARTS } from "./constants";
import { LANDMARK_COUNT } from "./landmarks";
import { dayFrom } from "./rules";
import { isTableBuilt } from "./structures";
import type { Player, State } from "./types";
export function causeOfDeath({ harm }: Pick<Player, "harm">) {
  if (!harm) return "Miškas buvo stipresnis.";
  if (harm === "cold") return "Tave pražudė šaltis.";
  return `Tave įveikė: ${ENEMY_NAMES[harm].toLowerCase()}.`;
}
export type Tally = { label: string; value: string };
const kilometres = (metres: number) =>
  (metres / 1000).toLocaleString("lt-LT", { maximumFractionDigits: 1 }) + " km";
/** What the player did in this forest, for the last screen. */
export function talliesOf({ player, foundLandmarks }: State): Tally[] {
  const { kills, trees, metres } = player.deeds;
  return [
    { label: "Įveikta priešų", value: String(kills) },
    { label: "Nukirsta medžių", value: String(trees) },
    { label: "Nueita", value: kilometres(metres) },
    {
      label: "Rasta vietų",
      value: `${foundLandmarks.length}/${LANDMARK_COUNT}`,
    },
  ];
}
/** One reachable goal for the next try. The first one that was missed counts. */
export function nextGoal(state: State, record: number) {
  const days = dayFrom(state.elapsed) - 1;
  if (!isTableBuilt(state))
    return "Kitą kartą: pastatyk gamybos stalą, tada tvoras ir fakelus.";
  if (!state.foundLandmarks.length)
    return "Kitą kartą: eik link dūmų ar šviesos – ten guli geri įrankiai.";
  if (days < record) return `Iki tavo rekordo trūko ${record - days} d.`;
  if (state.radioParts < RADIO_PARTS)
    return `Kitą kartą: sutaisyk radiją (${state.radioParts}/${RADIO_PARTS}).`;
  return "Kitą kartą: iškviesk pagalbą ir atlaikyk apgultį.";
}
