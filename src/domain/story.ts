import { CONFIG } from "../config";
import { DAY_SECONDS, DAYLIGHT_SECONDS, RADIO_PARTS } from "./constants";
import { withdraw } from "./enemies";
import { activePlayers, isUp } from "./players";
import { dayFrom, isNight, takeItem } from "./rules";
import { partyOf, sharedRaidSize, spawnRaiders } from "./spawns";
import { RADIO } from "./structures";
import type { Cue, GameEvent, Player, State } from "./types";
const { firstCallDay, waveSeconds, waveSizes, daysPerExtraRaider } =
  CONFIG.finale;
export const SIEGE_WAVES = waveSeconds.length;
type Voice = {
  tell: (player: Player, message: string, tone?: GameEvent["tone"]) => void;
  emit: (message: string, tone?: GameEvent["tone"]) => void;
  cue: (cue: Cue) => void;
};
type Progress = Pick<
  State,
  "radioParts" | "siegeDay" | "isRescued" | "elapsed"
>;
export const isRadioWhole = ({ radioParts }: Pick<State, "radioParts">) =>
  radioParts >= RADIO_PARTS;
export const canCall = (state: Progress) =>
  isRadioWhole(state) &&
  !state.siegeDay &&
  !state.isRescued &&
  dayFrom(state.elapsed) >= firstCallDay;
/** The next step out of the forest, in the words for the player. */
export function objectiveOf(state: State, { inventory }: Player) {
  const { radioParts, siegeDay, siegeWaves, isRescued, elapsed } = state;
  if (isRescued) return null;
  if (siegeDay && siegeDay === dayFrom(elapsed) && isNight(elapsed))
    return `Išgyvenk iki aušros · banga ${Math.max(1, siegeWaves)}/${SIEGE_WAVES}`;
  if (siegeDay) return `Pagalba atvyks po ${siegeDay} dienos nakties. Ruoškis!`;
  if (canCall(state)) return "Kviesk pagalbą radiju prie laužo";
  if (isRadioWhole(state))
    return `Radijas veikia · ryšys nuo ${firstCallDay} dienos`;
  const progress = `${radioParts}/${RADIO_PARTS}`;
  return inventory.includes("part")
    ? `Įdėk radijo detalę prie laužo · ${progress}`
    : `Ieškok radijo detalių ten, kur dūmai ir šviesos · ${progress}`;
}
/** The radio and the last night, which lead out of the forest. */
export class Story {
  constructor(
    private readonly state: State,
    private readonly voice: Voice,
  ) {}
  /** Repairs the radio, and calls for help when it is whole. */
  useRadio(player: Player) {
    if (!isUp(player)) return false;
    if (!isRadioWhole(this.state)) return this.repair(player);
    if (canCall(this.state)) return this.call();
    this.voice.tell(player, this.silenceReason());
    return false;
  }
  private repair(player: Player) {
    const { state, voice } = this;
    const index = player.inventory.indexOf("part");
    if (index < 0) {
      voice.tell(
        player,
        "Radijas sugedęs. Detalių ieškok ten, kur matai dūmus ar šviesas.",
      );
      return false;
    }
    takeItem(player, index);
    state.radioParts++;
    voice.cue({ kind: "work", work: "hammer", position: RADIO.position });
    if (isRadioWhole(state))
      voice.emit(
        dayFrom(state.elapsed) >= firstCallDay
          ? "Radijas veikia! Kviesk pagalbą."
          : `Radijas veikia! Kol kas tik triukšmas – ryšys bus nuo ${firstCallDay} dienos.`,
        "success",
      );
    else
      voice.emit(
        `Radijui: ${state.radioParts}/${RADIO_PARTS} detalių.`,
        "success",
      );
    return true;
  }
  private call() {
    const { state, voice } = this;
    state.siegeDay = dayFrom(state.elapsed) + 1;
    voice.cue({ kind: "work", work: "radio", position: RADIO.position });
    voice.emit(
      "Pagalba atvyks poryt auštant! Bet radiją išgirdo ir laukiniai: rytoj naktį jie puls visi.",
      "danger",
    );
    return true;
  }
  private silenceReason() {
    const { isRescued, siegeDay } = this.state;
    if (isRescued) return "Gelbėtojai žino, kur esi.";
    if (siegeDay) return "Pagalba jau pakeliui.";
    return `Tik triukšmas. Ryšys bus nuo ${firstCallDay} dienos.`;
  }
  update() {
    const { state } = this;
    const day = dayFrom(state.elapsed);
    const isLastDay = day === CONFIG.finale.lastDay;
    if (isLastDay && !state.siegeDay && !state.isRescued) state.siegeDay = day;
    if (!state.siegeDay || state.isRescued) return;
    if (day > state.siegeDay) this.rescue();
    else if (day === state.siegeDay) this.sendWaves(day);
  }
  private sendWaves(day: number) {
    const { state, voice } = this;
    const sinceDusk = (state.elapsed % DAY_SECONDS) - DAYLIGHT_SECONDS;
    const start = waveSeconds[state.siegeWaves];
    if (start === undefined || sinceDusk < start) return;
    const size =
      waveSizes[state.siegeWaves]! + Math.floor(day / daysPerExtraRaider);
    state.siegeWaves++;
    const isLast = state.siegeWaves === SIEGE_WAVES;
    const count = sharedRaidSize(size, activePlayers(state).length);
    const party = partyOf(day, count);
    spawnRaiders(state, isLast ? ["chief", ...party.slice(1)] : party);
    voice.emit(
      isLast
        ? "Paskutinė banga! Juos veda vadas."
        : `Apgultis! ${state.siegeWaves} banga iš ${SIEGE_WAVES}.`,
      "danger",
    );
  }
  private rescue() {
    const { state, voice } = this;
    state.isRescued = true;
    for (const enemy of state.enemies) if (enemy.raid) withdraw(enemy);
    voice.emit("Išaušo! Pagalba atvyko – tu išgyvenai.", "success");
  }
}
