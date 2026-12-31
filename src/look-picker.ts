import type { Look } from "./domain/types";
import { paintPortrait } from "./render/portrait";
const NAMES: Record<Look, string> = { man: "Vyras", woman: "Moteris" };
const LOOKS = Object.keys(NAMES) as Look[];
const choice = (look: Look) => `
  <label class="look">
    <input type="radio" name="look" value="${look}">
    <canvas width="176" height="176" aria-hidden="true"></canvas>
    <span>${NAMES[look]}</span>
  </label>`;
/** Lets the player choose the main character. It counts for every way to start a game. */
export function showLookPicker(chosen: Look, onChoose: (look: Look) => void) {
  const picker = document.createElement("fieldset");
  picker.className = "looks";
  picker.innerHTML =
    "<legend>Tavo veikėjas</legend>" + LOOKS.map(choice).join("");
  document.querySelector("#menu .menu-actions")!.before(picker);
  for (const look of LOOKS) {
    const input = picker.querySelector<HTMLInputElement>(`[value="${look}"]`)!;
    input.checked = look === chosen;
    input.addEventListener("change", () => onChoose(look));
    paintPortrait(input.parentElement!.querySelector("canvas")!, look);
  }
}
