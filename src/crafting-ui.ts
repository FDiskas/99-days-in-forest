import { RECIPES, RESOURCE_NAMES, STRUCTURE_NAMES } from "./domain/constants";
import type { Simulation } from "./domain/simulation";
import { isTableBuilt, STRUCTURE_KINDS } from "./domain/structures";
import type { StructureKind } from "./domain/types";
import { isAffordable } from "./domain/workshop";
import { ICONS } from "./icons";
const PURPOSES: Record<StructureKind, string> = {
  fence: "Niekas neperlips ir nepralauš",
  torch: "Šviečia visada, bet nesaugo",
  tower: "Žvėrys nepasieks, žmonės užlips",
  gate: "Atsidaro tik žaidėjams, patys užsidaro",
};
function costOf(kind: StructureKind) {
  const { planks, coal } = RECIPES[kind];
  const coalCost = coal
    ? ` + ${RESOURCE_NAMES.coal.toLowerCase()} ${coal}`
    : "";
  return `lentos ${planks}${coalCost}`;
}
const recipeRow = (kind: StructureKind, index: number) => `
  <button class="recipe" data-recipe="${kind}">
    <kbd class="keys-only">${index + 1}</kbd>${ICONS[kind]}
    <span><strong>${STRUCTURE_NAMES[kind]}</strong><small>${PURPOSES[kind]}</small></span>
    <em>${costOf(kind)}</em>
  </button>`;
/** The recipes of the crafting table. The game goes on while they are open. */
export class CraftingUI {
  private readonly panel: HTMLElement;
  constructor(craft: (kind: StructureKind) => void) {
    document.getElementById("hud")!.insertAdjacentHTML(
      "beforeend",
      `<section id="crafting" class="crafting" aria-label="Gamybos stalas" hidden>
        <header><strong>GAMYBOS STALAS</strong><span id="crafting-stock"></span></header>
        ${STRUCTURE_KINDS.map(recipeRow).join("")}
        <p class="small keys-only"><kbd>1 2 3 4</kbd> gaminti · <kbd>E</kbd> uždaryti</p>
      </section>`,
    );
    this.panel = document.getElementById("crafting")!;
    for (const button of this.recipes())
      button.addEventListener("click", () =>
        craft(button.dataset.recipe as StructureKind),
      );
  }
  private recipes() {
    return this.panel.querySelectorAll<HTMLButtonElement>("[data-recipe]");
  }
  get isOpen() {
    return !this.panel.hidden;
  }
  open() {
    this.panel.hidden = false;
  }
  close() {
    this.panel.hidden = true;
  }
  update(sim: Simulation) {
    if (!this.isOpen) return;
    const { state } = sim;
    if (!isTableBuilt(state) || sim.target()?.kind !== "table") {
      this.close();
      return;
    }
    const coal = state.player.inventory.filter((item) => item === "coal");
    document.getElementById("crafting-stock")!.textContent =
      `Lentos: ${state.planks} · Anglis: ${coal.length}`;
    for (const button of this.recipes())
      button.disabled = !isAffordable(
        button.dataset.recipe as StructureKind,
        state,
        state.player,
      );
  }
}
