import { DIFFICULTY_NAMES } from "./domain/constants";
import { forecast } from "./domain/forecast";
import type { Simulation } from "./domain/simulation";
import { objectiveOf } from "./domain/story";
import { causeOfDeath, nextGoal, talliesOf } from "./domain/summary";
import type { State } from "./domain/types";
const MARKUP = `
  <div id="goal" class="goal keys-only"><small>TIKSLAS</small><p id="objective"></p><p id="forecast"></p></div>
  <div id="dawn" class="dawn" role="status" hidden><small id="dawn-past"></small><strong id="dawn-day"></strong><p id="dawn-news"></p></div>`;
const el = (id: string) => document.getElementById(id)!;
const DAWN_SECONDS = 6;
function fillTallies(list: HTMLElement, state: State) {
  const rows = talliesOf(state).map(({ label, value }) => {
    const row = document.createElement("li");
    const name = document.createElement("span");
    const count = document.createElement("strong");
    name.textContent = label;
    count.textContent = value;
    row.append(name, count);
    return row;
  });
  list.replaceChildren(...rows);
}
/** What to do next, what the next night brings, and how the story ends. */
export class StoryUI {
  private dawnTimer = 0;
  constructor() {
    el("hud").insertAdjacentHTML("beforeend", MARKUP);
  }
  update({ state, day }: Simulation) {
    const objective =
      objectiveOf(state, state.player) ?? "Tu išgelbėtas. Kiek dar ištversi?";
    el("objective").textContent = objective;
    el("forecast").textContent = forecast(state, day);
    el("pause-goal").textContent =
      `${objective}. ${forecast(state, day).replace(/\.$/, "")}.`;
    el("pause-difficulty").textContent =
      `Sudėtingumas: ${DIFFICULTY_NAMES[state.difficulty]}`;
  }
  /** Celebrates the night that is over and names the next danger. */
  showDawn({ state, day }: Simulation) {
    el("dawn-past").textContent = `IŠGYVENTA PARŲ: ${day - 1}`;
    el("dawn-day").textContent = `${day} diena`;
    el("dawn-news").textContent = forecast(state, day);
    const banner = el("dawn");
    clearTimeout(this.dawnTimer);
    banner.hidden = true;
    // The new start of the animation needs one layout without the banner.
    void banner.offsetWidth;
    banner.hidden = false;
    this.dawnTimer = window.setTimeout(
      () => (banner.hidden = true),
      DAWN_SECONDS * 1000,
    );
  }
  showDeath(state: State, { days, record }: { days: number; record: number }) {
    el("death-cause").textContent = causeOfDeath(state.player);
    el("death-days").textContent =
      `Išgyventa ${days} parų. Rekordas: ${record}.`;
    fillTallies(el("death-tallies"), state);
    el("next-goal").textContent = nextGoal(state, record);
    el("death-menu").hidden = false;
    el("hud").hidden = true;
  }
  showRescue({ state, day }: Simulation) {
    el("rescue-days").textContent =
      `Pagalba atvyko ${day} dienos rytą. Apgultis atlaikyta.`;
    fillTallies(el("rescue-tallies"), state);
    el("rescue-menu").hidden = false;
  }
}
