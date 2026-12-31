import { CONFIG } from "../config";
import { nightKindOf, type NightKind } from "./weather";
import type { State } from "./types";
export type Threat = "siege" | "raid" | NightKind;
type Plans = Pick<State, "seed" | "siegeDay" | "isRescued">;
const { raids, finale } = CONFIG;
export const isRaidDay = (day: number) => day % raids.intervalDays === 0;
export const isSiegeDay = ({ siegeDay, isRescued }: Plans, day: number) =>
  siegeDay ? siegeDay === day : !isRescued && day === finale.lastDay;
export function threatOf(plans: Plans, day: number): Threat {
  if (isSiegeDay(plans, day)) return "siege";
  return isRaidDay(day) ? "raid" : nightKindOf(plans.seed, day);
}
const THREATS: Record<Threat, string | null> = {
  siege: "paskutinė apgultis",
  raid: "laukinių žmonių užpuolimas",
  bloodMoon: "kraujo mėnulis – daugiau vilkų, dvigubai kailių",
  fog: "tiršta migla – mažai ką matysi",
  frost: "speigas – dvigubai šalčiau",
  calm: null,
};
/** What the morning tells about the next two nights. */
export function forecast(plans: Plans, day: number) {
  const tonight = THREATS[threatOf(plans, day)];
  const tomorrow = THREATS[threatOf(plans, day + 1)];
  if (tonight) return `Šiąnakt: ${tonight}`;
  if (tomorrow) return `Rytoj naktį: ${tomorrow}`;
  const nights = raids.intervalDays - (day % raids.intervalDays);
  return `Iki užpuolimo: ${nights} d.`;
}
/** The first words of a special night. */
export const NIGHTFALL_NEWS: Record<NightKind, string | null> = {
  bloodMoon: "Pakilo kraujo mėnulis. Vilkai medžioja dvigubai dažniau.",
  fog: "Miške kyla tiršta migla.",
  frost: "Spaudžia speigas. Toli nuo laužo ilgai neištversi.",
  calm: null,
};
