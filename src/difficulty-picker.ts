import { DIFFICULTIES, DIFFICULTY_NAMES } from "./domain/constants";
import type { Difficulty } from "./domain/types";

const DESCRIPTIONS: Record<Difficulty, string> = {
  easy: "Be metikų ir milžinų. Bėgdamas nepavargsti.",
  medium: "Metikai mėto akmenis, bet milžinų nėra.",
  hard: "Visi priešai: metikai, milžinai ir jų vadas.",
};

const choice = (difficulty: Difficulty) => `
  <label class="difficulty">
    <input type="radio" name="difficulty" value="${difficulty}" aria-describedby="difficulty-note">
    <span>${DIFFICULTY_NAMES[difficulty]}</span>
  </label>`;

/** Lets the player choose how hard a new forest is. Saved forests keep their own difficulty. */
export function showDifficultyPicker(
  chosen: Difficulty,
  onChoose: (difficulty: Difficulty) => void,
) {
  const picker = document.createElement("fieldset");
  picker.className = "difficulties";
  picker.innerHTML =
    "<legend>Naujo žaidimo sudėtingumas</legend>" +
    DIFFICULTIES.map(choice).join("") +
    '<p id="difficulty-note" aria-live="polite"></p>';
  document.querySelector("#menu .menu-actions")!.before(picker);
  const note = picker.querySelector("#difficulty-note")!;
  note.textContent = DESCRIPTIONS[chosen];
  for (const difficulty of DIFFICULTIES) {
    const input = picker.querySelector<HTMLInputElement>(
      `[value="${difficulty}"]`,
    )!;
    input.checked = difficulty === chosen;
    input.addEventListener("change", () => {
      note.textContent = DESCRIPTIONS[difficulty];
      onChoose(difficulty);
    });
  }
}
