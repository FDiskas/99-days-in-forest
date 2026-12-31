import { CONFIG } from "../config";
import { DAY_SECONDS } from "./constants";
import { clamp, rng } from "./math";
import { dayFrom, isNight } from "./rules";
import { isExposed } from "./players";
import type { Player, State } from "./types";
const { specialNights: special, cold, raids } = CONFIG;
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
export type NightKind = "calm" | "fog" | "bloodMoon" | "frost";
const SPECIAL_KINDS = ["fog", "bloodMoon", "frost"] as const;
const NIGHT_STEP = 104729;
/** Like storms, special nights follow from the forest and need no place in the save. */
export function nightKindOf(seed: number, day: number): NightKind {
  const random = rng((seed ^ 0x51d3b) + day * NIGHT_STEP);
  const isPlain = random() >= special.chance;
  if (day < special.firstDay || day % raids.intervalDays === 0 || isPlain)
    return "calm";
  return SPECIAL_KINDS[Math.floor(random() * SPECIAL_KINDS.length)]!;
}
/** What this moment is like. By day every night kind is calm. */
export const nightKind = ({ seed, elapsed }: Moment): NightKind =>
  isNight(elapsed) ? nightKindOf(seed, dayFrom(elapsed)) : "calm";
/** Health that the cold takes from this player in one second. */
export const coldDamage = ({ hasCoat }: Player, moment: Moment) =>
  cold.damagePerSecond *
  (nightKind(moment) === "frost" ? special.frostCold : 1) *
  (hasCoat ? cold.coatShare : 1);
/** The share of the usual distance that eyes reach at this moment. */
export const sightShare = (moment: Moment) =>
  nightKind(moment) === "fog" ? special.fogSight : 1;
/** Only the ring of the campfire keeps people warm. Torches do not. */
export const isFreezing = (
  player: Player,
  state: Moment & Pick<State, "fuel">,
) => isCold(state) && isExposed(player, state);
