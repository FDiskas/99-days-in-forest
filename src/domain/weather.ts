import { CONFIG } from "../config";
import { DAY_SECONDS } from "./constants";
import { clamp, rng } from "./math";
import { dayFrom, isNight } from "./rules";
import { isExposed } from "./players";
import type { Player, State } from "./types";
const {
  firstDay,
  chancePerDay,
  seconds,
  riseSeconds,
  fuelBurnRate: burnRate,
} = CONFIG.storms;
const SEED_STEP = 7919;
type Moment = Pick<State, "seed" | "elapsed">;
/** Seconds of the day. A storm always ends on the day of its start. */
type Storm = { start: number; end: number };
/** The same forest has the same weather, so storms need no place in the save. */
export function stormOfDay(seed: number, day: number): Storm | null {
  const random = rng(seed + day * SEED_STEP);
  if (day < firstDay || random() >= chancePerDay) return null;
  const [shortest, longest] = seconds;
  const length = shortest + random() * (longest - shortest);
  const start = random() * (DAY_SECONDS - length);
  return { start, end: start + length };
}
/** 0 in calm weather, 1 at the height of a storm. */
export function stormStrength({ seed, elapsed }: Moment) {
  const storm = stormOfDay(seed, dayFrom(elapsed));
  if (!storm) return 0;
  const hour = elapsed % DAY_SECONDS;
  const sinceEdge = Math.min(hour - storm.start, storm.end - hour);
  return clamp(sinceEdge / riseSeconds, 0, 1);
}
export const isStormy = (moment: Moment) => stormStrength(moment) > 0;
export const fuelBurnRate = (moment: Moment) =>
  1 + (burnRate - 1) * stormStrength(moment);
/** Every night is cold. A storm by day is cold only without a fire. */
export const isCold = (state: Moment & Pick<State, "fuel">) =>
  isNight(state.elapsed) || (state.fuel <= 0 && isStormy(state));
/** Only the ring of the campfire keeps people warm. Torches do not. */
export const isFreezing = (
  player: Player,
  state: Moment & Pick<State, "fuel">,
) => isCold(state) && isExposed(player, state);
