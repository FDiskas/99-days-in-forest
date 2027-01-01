import {
  JAVELINS_PER_CRAFT,
  MAX_JAVELINS,
  PLANKS_PER_LOG,
  RECIPE_NAMES,
  RECIPES,
  RESOURCE_NAMES,
  STRUCTURE_NAMES,
  TABLE_LOGS,
} from "./constants";
import { towerUnder } from "./climbing";
import { GARMENTS, isGarmentKind, wears } from "./garments";
import { distance } from "./math";
import {
  crateSpot,
  placementProblem,
  siteFor,
  type Surroundings,
} from "./placement";
import { activePlayers, isUp } from "./players";
import { takeItem } from "./rules";
import { GRINDER, isStructureKind, isTableBuilt, TABLE } from "./structures";
import type {
  Crate,
  Cue,
  GameEvent,
  Player,
  RecipeKind,
  ResourceKind,
  State,
  Structure,
  StructureKind,
  Vec2,
  WorkSound,
} from "./types";
/** A guest acts on an old picture, so the rules accept a little more than the view. */
const CRAFTING_REACH = 5;
type Voice = {
  tell: (player: Player, message: string, tone?: GameEvent["tone"]) => void;
  emit: (message: string, tone?: GameEvent["tone"]) => void;
  cue: (cue: Cue) => void;
};
const countOf = ({ inventory }: Player, kind: ResourceKind) =>
  inventory.filter((item) => item === kind).length;
/** What a recipe takes out of the bag. */
export function itemsOf(kind: RecipeKind) {
  const costs = Object.entries(RECIPES[kind]) as [
    ResourceKind | "planks",
    number,
  ][];
  return costs.filter(
    (cost): cost is [ResourceKind, number] =>
      cost[0] !== "planks" && cost[1] > 0,
  );
}
/** The first thing that is missing for a recipe, or null. */
function shortageOf(
  kind: RecipeKind,
  { planks }: Pick<State, "planks">,
  player: Player,
) {
  const cost = RECIPES[kind].planks;
  if (planks < cost) return `Trūksta lentų: ${planks}/${cost}.`;
  const missing = itemsOf(kind).find(
    ([item, count]) => countOf(player, item) < count,
  );
  if (!missing) return null;
  const [item, count] = missing;
  return `Maiše trūksta: ${RESOURCE_NAMES[item]} ${countOf(player, item)}/${count}.`;
}
/** Why it makes no sense to craft this again. */
const surplusOf = (kind: RecipeKind, player: Player) => {
  if (isGarmentKind(kind) && wears(player, kind)) return GARMENTS[kind].owned;
  if (
    kind === "javelins" &&
    player.javelins + JAVELINS_PER_CRAFT > MAX_JAVELINS
  )
    return `Daugiau kaip ${MAX_JAVELINS} iečių nepaneši.`;
  return null;
};
export const isAffordable = (
  kind: RecipeKind,
  state: Pick<State, "planks">,
  player: Player,
) => !shortageOf(kind, state, player) && !surplusOf(kind, player);
/** Wood work next to the fire: the blueprint, the saw, the table and what it makes. */
export class Workshop {
  constructor(
    private readonly surroundings: Surroundings,
    private readonly voice: Voice,
  ) {}
  private get state() {
    return this.surroundings.state;
  }
  private sound(work: WorkSound, position: Vec2) {
    this.voice.cue({ kind: "work", work, position });
  }
  private takeLog(player: Player) {
    const index = player.inventory.indexOf("log");
    if (index >= 0) return takeItem(player, index);
    this.voice.tell(player, "Maiše nėra malkų. Nukirsk medį.", "danger");
    return null;
  }
  /** Throws a log into the blueprint of the table. */
  supplyTable(player: Player) {
    const { state, voice } = this;
    if (!isUp(player) || isTableBuilt(state) || !this.takeLog(player))
      return false;
    state.tableLogs++;
    this.sound("hammer", TABLE.position);
    if (isTableBuilt(state))
      voice.emit(
        "Stalas ir lentpjūvė pastatyti! Mesk malkas į lentpjūvę.",
        "success",
      );
    else voice.tell(player, `Stalui: ${state.tableLogs}/${TABLE_LOGS} malkų.`);
    return true;
  }
  /** Throws a log into the saw. Its planks go to the stock of the whole team. */
  saw(player: Player) {
    const { state } = this;
    if (!isUp(player) || !isTableBuilt(state) || !this.takeLog(player))
      return false;
    state.planks += PLANKS_PER_LOG;
    this.sound("saw", GRINDER.position);
    this.voice.tell(
      player,
      `+${PLANKS_PER_LOG} lentos. Sandėlyje: ${state.planks}.`,
      "success",
    );
    return true;
  }
  craft(kind: RecipeKind, player: Player) {
    const { state, voice } = this;
    if (!isUp(player) || !isTableBuilt(state)) return false;
    if (distance(player.position, TABLE.position) > CRAFTING_REACH) {
      voice.tell(player, "Priartėk prie stalo.");
      return false;
    }
    const problem = surplusOf(kind, player) ?? shortageOf(kind, state, player);
    if (problem) {
      voice.tell(player, problem, "danger");
      return false;
    }
    state.planks -= RECIPES[kind].planks;
    for (const [item, count] of itemsOf(kind))
      for (let i = 0; i < count; i++)
        takeItem(player, player.inventory.indexOf(item));
    this.sound("hammer", TABLE.position);
    voice.tell(
      player,
      `Pagaminta: ${RECIPE_NAMES[kind]}. ${this.handOver(kind, player)}`,
      "success",
    );
    return true;
  }
  /** Gives the finished thing to the player. Returns how to use it. */
  private handOver(kind: RecipeKind, player: Player) {
    if (isStructureKind(kind)) {
      player.kits[kind]++;
      return "Spausk {build} ir statyk {place}.";
    }
    if (isGarmentKind(kind)) {
      const { flag, effect } = GARMENTS[kind];
      player[flag] = true;
      return effect;
    }
    player.javelins += JAVELINS_PER_CRAFT;
    return "Mesti: spausk {throw}.";
  }
  /** Where the kit would stand now, and what is wrong with this place. */
  preview(kind: StructureKind, player: Player) {
    const site = siteFor(player, kind, this.state.structures);
    const problem = placementProblem(site, player, this.surroundings);
    return { site, problem };
  }
  build(kind: StructureKind, player: Player) {
    const { state, voice } = this;
    if (!isUp(player)) return false;
    if (!player.kits[kind]) {
      voice.tell(player, "Nėra ką statyti. Pagamink prie stalo.");
      return false;
    }
    const { site, problem } = this.preview(kind, player);
    if (problem) {
      voice.tell(player, problem, "danger");
      return false;
    }
    player.kits[kind]--;
    state.structures = [
      ...state.structures,
      { id: "B" + state.nextId++, ...site },
    ];
    this.sound("hammer", site.position);
    return true;
  }
  /** Puts one kit on the ground as a crate, for example for a friend. */
  drop(kind: StructureKind, player: Player) {
    const { state, voice } = this;
    if (!isUp(player)) return false;
    if (!player.kits[kind]) {
      voice.tell(player, "Nėra ką išmesti. Pagamink prie stalo.");
      return false;
    }
    player.kits[kind]--;
    const position = crateSpot(player, this.surroundings);
    state.crates.push({ id: "K" + state.nextId++, position, kind });
    voice.tell(player, `Išmesta: ${STRUCTURE_NAMES[kind]}.`);
    return true;
  }
  pickUp(crate: Crate, player: Player) {
    const { state, voice } = this;
    if (!isUp(player) || !state.crates.includes(crate)) return false;
    state.crates = state.crates.filter((other) => other !== crate);
    player.kits[crate.kind]++;
    voice.tell(
      player,
      `Paimta: ${STRUCTURE_NAMES[crate.kind]}. Spausk {build} ir statyk {place}.`,
      "success",
    );
    return true;
  }
  /** Takes a structure back as a kit, for example to open a way through a fence. */
  dismantle(structure: Structure, player: Player) {
    const { state, voice } = this;
    if (!isUp(player) || !state.structures.includes(structure)) return false;
    const living = state.enemies.filter(({ hp }) => hp > 0);
    const isInUse = [...activePlayers(state), ...living].some(
      (body) => towerUnder(body, state) === structure,
    );
    if (isInUse) {
      voice.tell(player, "Bokšte kažkas yra.", "danger");
      return false;
    }
    state.structures = state.structures.filter((other) => other !== structure);
    this.sound("hammer", structure.position);
    // A used trap would come back as a new one.
    if (structure.bites) {
      voice.tell(player, "Panaudoti spąstai išardyti. Jie sulūžo.");
      return true;
    }
    player.kits[structure.kind]++;
    voice.tell(player, `Išardyta: ${STRUCTURE_NAMES[structure.kind]}.`);
    return true;
  }
}
