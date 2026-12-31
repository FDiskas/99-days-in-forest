import { STRUCTURE_NAMES } from "./domain/constants";
import type { Simulation } from "./domain/simulation";
import { isTableBuilt, STRUCTURE_KINDS } from "./domain/structures";
import type { StructureKind } from "./domain/types";
import { ICONS } from "./icons";
const cell = (kind: StructureKind) => `
  <button class="inventory-cell" data-kit="${kind}" title="${STRUCTURE_NAMES[kind]}">
    ${ICONS[kind]}<b></b><span class="sr-only">${STRUCTURE_NAMES[kind]}</span>
  </button>`;
/** Takes the place of the bag while the player builds: what is finished and what is chosen. */
export class KitUI {
  private readonly panel: HTMLElement;
  constructor(select: (kind: StructureKind) => void) {
    document.getElementById("hud")!.insertAdjacentHTML(
      "beforeend",
      `<section id="kits" class="inventory" aria-label="Statyba" hidden>
        <div class="inventory-title"><span>STATYBA</span><strong id="kit-total"></strong></div>
        <div id="kit-grid">${STRUCTURE_KINDS.map(cell).join("")}</div>
        <p id="selected-kit" class="selected-item"></p>
        <p id="kit-planks" class="planks"><span>Lentos prie stalo</span><strong></strong></p>
        <p class="small keys-only"><kbd>R</kbd> / <kbd>ratukas</kbd> pasirinkti · <kbd>G</kbd> išmesti<br><kbd>Pelė</kbd> statyti · <kbd>X</kbd> ardyti</p>
      </section>`,
    );
    this.panel = document.getElementById("kits")!;
    for (const button of this.cells())
      button.addEventListener("click", () =>
        select(button.dataset.kit as StructureKind),
      );
  }
  private cells() {
    return this.panel.querySelectorAll<HTMLButtonElement>("[data-kit]");
  }
  update({ state }: Simulation) {
    const { kit, kits, slot } = state.player;
    const isBuilding = slot === 4;
    this.panel.hidden = !isBuilding;
    document.getElementById("bag")!.hidden = isBuilding;
    if (!isBuilding) return;
    for (const button of this.cells()) {
      const count = kits[button.dataset.kit as StructureKind];
      button.disabled = !count;
      button.classList.toggle("active", !!count && button.dataset.kit === kit);
      button.querySelector("b")!.textContent = count ? String(count) : "";
    }
    const total = Object.values(kits).reduce((sum, count) => sum + count, 0);
    document.getElementById("kit-total")!.textContent = String(total);
    document.getElementById("selected-kit")!.textContent = kits[kit]
      ? `${STRUCTURE_NAMES[kit]} · ${kits[kit]}`
      : "Nieko nepagaminta";
    const planks = document.getElementById("kit-planks")!;
    planks.hidden = !isTableBuilt(state);
    planks.querySelector("strong")!.textContent = String(state.planks);
  }
}
