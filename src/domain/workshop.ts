import {
  PLANKS_PER_LOG,
  RECIPES,
  RESOURCE_NAMES,
  STRUCTURE_NAMES,
  TABLE_LOGS,
} from "./constants";
import { towerUnder } from "./climbing";
import { distance } from "./math";
import {
  crateSpot,
  placementProblem,
  siteFor,
  type Surroundings,
} from "./placement";
import { activePlayers, isUp } from "./players";
import { takeItem } from "./rules";
import { GRINDER, isTableBuilt, TABLE } from "./structures";
import type {
  Crate,
  Cue,
  GameEvent,
  Player,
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
const countOf = ({ inventory }: Player, kind: "log" | "coal") =>
  inventory.filter((item) => item === kind).length;
export const isAffordable = (
  kind: StructureKind,
  { planks }: Pick<State, "planks">,
  player: Player,
) =>
  planks >= RECIPES[kind].planks &&
  countOf(player, "coal") >= RECIPES[kind].coal;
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
  craft(kind: StructureKind, player: Player) {
    const { state, voice } = this;
    if (!isUp(player) || !isTableBuilt(state)) return false;
    if (distance(player.position, TABLE.position) > CRAFTING_REACH) {
      voice.tell(player, "Priartėk prie stalo.");
      return false;
    }
    const { planks, coal } = RECIPES[kind];
    if (!isAffordable(kind, state, player)) {
      const isShortOfPlanks = state.planks < planks;
      voice.tell(
        player,
        isShortOfPlanks
          ? `Trūksta lentų: ${state.planks}/${planks}.`
          : `Maiše trūksta: ${RESOURCE_NAMES.coal}.`,
        "danger",
      );
      return false;
    }
    state.planks -= planks;
    for (let i = 0; i < coal; i++)
      takeItem(player, player.inventory.indexOf("coal"));
    player.kits[kind]++;
    this.sound("hammer", TABLE.position);
    voice.tell(
      player,
      `Pagaminta: ${STRUCTURE_NAMES[kind]}. Spausk {build} ir statyk {place}.`,
      "success",
    );
    return true;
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
    player.kits[structure.kind]++;
    this.sound("hammer", structure.position);
    voice.tell(player, `Išardyta: ${STRUCTURE_NAMES[structure.kind]}.`);
    return true;
  }
}
