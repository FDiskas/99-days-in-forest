import { RECIPE_NAMES, RECIPES, RESOURCE_NAMES } from "./domain/constants";
import type { Simulation } from "./domain/simulation";
import { isTableBuilt, RECIPE_KINDS } from "./domain/structures";
import type { RecipeKind, ResourceKind } from "./domain/types";
import { isAffordable, itemsOf } from "./domain/workshop";
import { ICONS } from "./icons";
const PURPOSES: Record<RecipeKind, string> = {
  fence: "Niekas neperlips ir nepralauš",
  torch: "Šviečia visada, bet nesaugo",
  tower: "Žvėrys nepasieks, žmonės užlips",
  gate: "Atsidaro tik žaidėjams, patys užsidaro",
  trap: "Sužeidžia tą, kas užlipa. Susidėvi",
  bell: "Suskamba, kai priešai artėja",
  coat: "Naktį šąli perpus lėčiau",
  javelins: "Pasiekia priešą iš toli",
};
/** Things from the bag that recipes need. */
const STOCK: ResourceKind[] = ["coal", "pelt", "bone", "part"];
function costOf(kind: RecipeKind) {
  const { planks } = RECIPES[kind];
  const items = itemsOf(kind).map(
    ([item, count]) => `${RESOURCE_NAMES[item].toLowerCase()} ${count}`,
  );
  return [...(planks ? [`lentos ${planks}`] : []), ...items].join(", ");
}
function stockOf({ state }: Simulation) {
  const { planks, player } = state;
  const items = STOCK.map((kind) => ({
    kind,
    count: player.inventory.filter((item) => item === kind).length,
  })).filter(({ count }) => count);
  return [
    `Lentos: ${planks}`,
    ...items.map(({ kind, count }) => `${RESOURCE_NAMES[kind]}: ${count}`),
  ].join(" · ");
}
const recipeRow = (kind: RecipeKind, index: number) => `
  <button class="recipe" data-recipe="${kind}">
    <kbd class="keys-only">${index + 1}</kbd>${ICONS[kind]}
    <span><strong>${RECIPE_NAMES[kind]}</strong><small>${PURPOSES[kind]}</small></span>
    <em>${costOf(kind)}</em>
  </button>`;
/** The recipes of the crafting table. The game goes on while they are open. */
export class CraftingUI {
  private readonly panel: HTMLElement;
  constructor(craft: (kind: RecipeKind) => void) {
    document.getElementById("hud")!.insertAdjacentHTML(
      "beforeend",
      `<section id="crafting" class="crafting" aria-label="Gamybos stalas" hidden>
        <header><strong>GAMYBOS STALAS</strong><span id="crafting-stock"></span></header>
        ${RECIPE_KINDS.map(recipeRow).join("")}
        <p class="small keys-only"><kbd>1–8</kbd> gaminti · <kbd>E</kbd> uždaryti</p>
      </section>`,
    );
    this.panel = document.getElementById("crafting")!;
    for (const button of this.recipes())
      button.addEventListener("click", () =>
        craft(button.dataset.recipe as RecipeKind),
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
    document.getElementById("crafting-stock")!.textContent = stockOf(sim);
    for (const button of this.recipes())
      button.disabled = !isAffordable(
        button.dataset.recipe as RecipeKind,
        state,
        state.player,
      );
  }
}
