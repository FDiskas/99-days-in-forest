import { CONFIG } from "./config";
import { nameKeys, nameTouchButtons } from "./control-names";
import {
  DIFFICULTY_NAMES,
  DAY_SECONDS,
  DAYLIGHT_SECONDS,
  ENEMY_NAMES,
  FUEL_SECONDS,
  MAX_HP,
  MAX_JAVELINS,
  MAX_STAMINA,
  NIGHT_SECONDS,
  RADIO_PARTS,
  RECIPE_NAMES,
  RESOURCE_NAMES,
  TREE_NAMES,
  STRUCTURE_NAMES,
  TABLE_LOGS,
} from "./domain/constants";
import { GARMENT_KINDS, GARMENTS, wears } from "./domain/garments";
import { FULLSCREEN_FACE } from "./fullscreen";
import { ICONS } from "./icons";
import { screenBearing, headingLabel, radius } from "./domain/math";
import type { Simulation } from "./domain/simulation";
import { dayFrom, fuelIndex, isFuel, lootName } from "./domain/rules";
import { canCall, isRadioWhole } from "./domain/story";
import {
  isFreezing,
  isStormy,
  nightKind,
  type NightKind,
} from "./domain/weather";
import { isTableBuilt } from "./domain/structures";
import type {
  GameEvent,
  GarmentKind,
  MaterialKind,
  Resource,
  ResourceKind,
  Slot,
  State,
  Target,
} from "./domain/types";
import type { TouchMode } from "./touch/touch-mode";
export type PauseInfo = {
  isSaved: boolean;
  isShared: boolean;
  isGuest: boolean;
};
type Handlers = {
  start: () => void;
  continueGame: () => void;
  resume: () => void;
  pause: () => void;
  menu: () => void;
  mute: () => void;
  quality: () => void;
  camera: () => void;
  slot: (slot: Slot) => void;
  throwJavelin: () => void;
  select: (index: number) => void;
  restart: () => void;
};
const TOUCH_GUIDE = `
  <ul class="touch-guide touch-only">
    <li><strong>Kairė pusė</strong> – eiti. Išstumk nykštį už žiedo – bėgsi.</li>
    <li><strong>Dešinė pusė</strong> – brauk, kad dairytumeisi.</li>
    <li><strong>Didysis mygtukas</strong> – kirsti, durti, statyti. Laikyk – kartos, brauk – suksi vaizdą.</li>
    <li><strong>Maišo langelis</strong> – pasirinkti kurą arba išmesti daiktą.</li>
    <li><strong>Kiti mygtukai</strong> atsiranda, kai jų reikia: paimti, kurti laužą, sodinti, ardyti.</li>
    <li><strong>Su draugais</strong> – viršuje mygtukai pamojuoti, parodyti pirštu ir rašyti.</li>
    <li><strong>Pauzė</strong> – kamera, grafika ir garsas.</li>
  </ul>`;
const KEY_PURPOSES = [
  ["W A S D", "Judėti"],
  ["SHIFT", "Bėgti"],
  ["TARPAS", "Pašokti"],
  ["CTRL", "Atsitūpti / atsistoti"],
  ["PELĖ", "Žvalgytis / kirsti"],
  ["E", "Paimti / laužas"],
  ["1 2 3", "Įrankiai"],
  ["T", "Mesti ietį"],
  ["V / B", "Pamojuoti / rodyti"],
  ["ENTER", "Rašyti draugams"],
  ["4", "Statyti"],
  ["X", "Išardyti statinį"],
  ["C", "Keisti kamerą"],
  ["F", "Sodinti sėklą"],
  ["R / G", "Pasirinkti / išmesti"],
  ["P / ESC", "Pauzė"],
  ["Q", "Papildyti laužą"],
  ["K", "Grafikos kokybė"],
  ["M", "Įjungti / išjungti garsą"],
];
/** The start menu and the pause menu show the same list. */
const KEY_GUIDE = `
  <div class="controls keys-only">
    ${KEY_PURPOSES.map(([keys, purpose]) => `<div><kbd>${keys}</kbd> ${purpose}</div>`).join("")}
  </div>`;
const garmentIcon = (kind: GarmentKind) =>
  `<span class="icon" data-garment="${kind}" title="${RECIPE_NAMES[kind]}. ${GARMENTS[kind].effect}" hidden>${ICONS[kind]}</span>`;
const TOUCH_SETTINGS = `
  <div class="touch-settings touch-only">
    <button class="ui-button" id="touch-camera">Kamera</button>
    <button class="ui-button" id="touch-quality">Grafika: Auto</button>
    <button class="ui-button" id="touch-audio">Garsas</button>
  </div>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const formatTime = (seconds: number) =>
  Math.floor(seconds / 60) +
  ":" +
  String(Math.floor(seconds % 60)).padStart(2, "0");
const LOW_HEALTH = 0.4;
const SHOWN_MESSAGES = 4;
const MESSAGE_SECONDS = 7;
const NIGHT_NAMES: Record<NightKind, string> = {
  calm: "Naktis",
  fog: "Migla",
  bloodMoon: "Kraujo mėnulis",
  frost: "Speigas",
};
const MATERIAL_USES: Record<MaterialKind, string> = {
  pelt: "drabužiams ir krepšiui",
  bone: "spąstams, ietims ir šarvams",
  part: "radijui arba varpui",
};
/** What a thing in the bag is good for. */
const useOf = (kind: ResourceKind) =>
  isFuel(kind)
    ? `+${formatTime(FUEL_SECONDS[kind])} min. ugnies`
    : MATERIAL_USES[kind];
const speakerOf = ({ player, companions }: State, id: string) =>
  [player, ...companions].find((one) => one.id === id)?.name ?? "Draugas";
function fireLabel({ state }: Simulation) {
  const { player, fuel } = state;
  const kind = player.inventory[fuelIndex(player)];
  if (!kind) return "Laužui reikia kuro: malkų, anglies, degalų ar sėklų";
  const verb = fuel > 0 ? "Papildyti laužą" : "Užkurti laužą";
  return `{fire} · ${verb} · ${RESOURCE_NAMES[kind]}`;
}
function radioLabel({ state }: Simulation) {
  if (canCall(state)) return "{interact} · Kviesti pagalbą";
  if (isRadioWhole(state)) return "Radijas veikia";
  const progress = `${state.radioParts}/${RADIO_PARTS}`;
  return state.player.inventory.includes("part")
    ? `{interact} · Įdėti radijo detalę · ${progress}`
    : `Sugedęs radijas · trūksta detalių · ${progress}`;
}
function pickupLabel({ kind }: Resource, sim: Simulation) {
  const { inventory, javelins } = sim.state.player;
  const [count, limit] =
    kind === "javelin"
      ? [javelins, MAX_JAVELINS]
      : [inventory.length, sim.capacity];
  return `{interact} · Paimti ${RESOURCE_NAMES[kind]} (${count}/${limit})`;
}
function workshopLabel(kind: "table" | "grinder", { state }: Simulation) {
  const logs = state.player.inventory.filter((item) => item === "log").length;
  if (kind === "table" && isTableBuilt(state)) return "{interact} · Gaminti";
  if (kind === "grinder")
    return logs
      ? `{interact} · Įmesti malką į lentpjūvę (turi ${logs})`
      : "Lentpjūvei reikia malkų";
  const progress = `${state.tableLogs}/${TABLE_LOGS}`;
  return logs
    ? `{interact} · Įmesti malką stalui · ${progress}`
    : `Stalo brėžinys · trūksta malkų · ${progress}`;
}
/** What the next click builds, or why it cannot. */
function buildLabel({ state, workshop }: Simulation) {
  const { player } = state;
  if (player.slot !== 4 || !player.kits[player.kit]) return "";
  const { problem } = workshop.preview(player.kit, player);
  return (
    problem ??
    `{click} · Pastatyti: ${STRUCTURE_NAMES[player.kit]} · {drop} · Išmesti`
  );
}
/** Names commands in braces, see `control-names.ts`. */
function targetLabel(target: Target | null, sim: Simulation) {
  if (!target) return "";
  switch (target.kind) {
    case "fire":
      return fireLabel(sim);
    case "radio":
      return radioLabel(sim);
    case "table":
    case "grinder":
      return workshopLabel(target.kind, sim);
    case "structure":
      return (
        "{dismantle} · Išardyti: " +
        STRUCTURE_NAMES[target.structure.kind] +
        (target.structure.kind === "tower" ? " · {climb}" : "")
      );
    case "crate":
      return `{interact} · Paimti dėžę: ${STRUCTURE_NAMES[target.crate.kind]}`;
    case "resource":
      return pickupLabel(target.resource, sim);
    case "chest": {
      const chest = target.chest,
        loot = chest.loot;
      if (!sim.state.openedChests.includes(chest.id))
        return "{interact} · Atidaryti skrynią";
      return (
        "{interact} · Paimti " +
        (loot.kind === "resource"
          ? RESOURCE_NAMES[loot.resource]
          : { axe: "Kirvis", spear: "Ietis", bag: "Maišas" }[loot.tool] +
            " " +
            loot.level +
            " lygis")
      );
    }
    case "tree":
      return (
        TREE_NAMES[target.tree.level] +
        " · " +
        (sim.state.treeHp[target.tree.id] ?? target.tree.hp) +
        "/" +
        target.tree.hp +
        " HP · {click}"
      );
    case "companion":
      return `{interact} · Padėti atsikelti: ${target.player.name}`;
    case "enemy":
      return (
        ENEMY_NAMES[target.enemy.kind] +
        " · " +
        Math.ceil(target.enemy.hp) +
        " HP · {click}"
      );
  }
}
export class UI {
  private lastInventory = "";
  constructor(
    private container: HTMLElement,
    private touchMode: TouchMode,
    handlers: Handlers,
  ) {
    container.insertAdjacentHTML(
      "beforeend",
      `
   <div id="hud" hidden>
    <div id="vignette"></div><div id="frost"></div><div id="hurt"></div>
    <div class="top-left"><p class="eyebrow">IŠGYVENIMAS</p><div class="day-row"><span id="day">1</span><div><strong>DIENA</strong><small id="phase">Diena</small></div></div><div class="daytrack"><span id="day-progress"></span><i style="left:${(DAYLIGHT_SECONDS / DAY_SECONDS) * 100}%"></i></div><p class="small" id="day-time">0:00</p></div>
    <div class="compass" id="compass"><div class="compass-heading"><span class="compass-icon" id="compass-arrow">${ICONS.compass}</span><span id="camp-distance">LAUŽAS · 5 m</span></div><div id="compass-label">N · E · S · W</div></div>
    <div class="top-right"><button class="ui-button compact" id="audio-toggle" aria-label="Įjungti arba išjungti garsą"><span id="audio-state">Garsas</span><span class="keys-only"> · M</span></button><button class="ui-button compact" id="pause" aria-label="Pauzė"><span class="touch-only icon">${ICONS.pause}</span><span class="keys-only">Pauzė · P</span></button><button class="ui-button compact" id="quality" title="K - keisti grafikos kokybe">Grafika: Auto</button><button class="ui-button compact" data-fullscreen>${FULLSCREEN_FACE}</button><div id="fps"></div></div>
    <div id="crouching" class="crouching" hidden><strong>TUPI</strong> Priešai pastebi iš dvigubai mažesnio atstumo · Ctrl – atsistoti</div><div id="danger" hidden>PLĖŠRŪNAS UŽUODŽIA TAVE</div><div class="crosshair"><i></i><i></i></div><div id="target" class="target"></div><div id="loot-preview" class="loot-preview" hidden></div>
    <div class="messages" id="messages" aria-live="polite"></div>
    <div class="bottom-left">
     <div class="status-label"><span class="icon health">${ICONS.heart}</span><span>SVEIKATA</span>${GARMENT_KINDS.map(garmentIcon).join("")}<strong id="health">100 / 100</strong></div><div class="meter"><div id="health-bar" class="health-bar"></div></div>
     <div class="stamina" id="stamina"><span>IŠTVERMĖ</span><div class="meter"><div id="stamina-bar" class="stamina-bar"></div></div></div>
     <div class="status-label"><span class="icon fire">${ICONS.fire}</span><span>LAUŽAS</span><strong id="fuel">UŽGESĘS</strong></div><div class="meter"><div id="fuel-bar" class="fuel-bar"></div></div><p id="safe-status" class="small">Ugnis nedega</p>
    </div>
    <div class="hotbar" aria-label="Įrankiai"><button class="slot" data-slot="1"><span class="key">1</span>${ICONS.axe}<small id="axe-level">I lygis</small></button><button class="slot" data-slot="2"><span class="key">2</span>${ICONS.spear}<small id="spear-level">Nėra</small></button><button class="slot" data-slot="3"><span class="key">3</span>${ICONS.bag}<small id="bag-level">I lygis</small></button><button class="slot" data-slot="4"><span class="key">4</span><span id="kit-icon">${ICONS.hammer}</span><small id="kit-name">Statyba</small></button><button class="slot javelins keys-only" id="javelins" hidden><span class="key">T</span>${ICONS.javelin}<small id="javelin-count"></small></button></div>
    <div id="bag" class="inventory"><div class="inventory-title"><span>MAIŠAS</span><strong id="bag-count">0 / 5</strong></div><div id="inventory-grid"></div><p id="selected-item" class="selected-item"></p><p id="planks" class="planks" hidden><span>Lentos prie stalo</span><strong id="plank-count">0</strong></p><p class="small keys-only"><kbd>R</kbd> pasirinkti · <kbd>G</kbd> išmesti<br><kbd>Q</kbd> laužas · <kbd>F</kbd> sodinti · <kbd>X</kbd> ardyti</p></div>
   </div>
   <div class="overlay" id="menu"><div class="menu-card"><div class="menu-kicker"><span class="tiny-fire">${ICONS.fire}</span> MIŠKO IŠGYVENIMAS</div><h1>99 <span>DIENOS</span><br>MIŠKE</h1><p class="tagline">Kol dega ugnis, dar turi vilties.</p><div class="menu-actions"><button class="ui-button primary" id="new-game">Naujas žaidimas</button><button class="ui-button" id="continue-game">Tęsti žaidimą</button><button class="ui-button" data-fullscreen>${FULLSCREEN_FACE}</button></div><p class="record">REKORDAS <strong id="record">0</strong> DIENŲ</p><div class="divider"></div>${TOUCH_GUIDE}${KEY_GUIDE}<p class="small">Viena para – ${DAY_SECONDS / 60} min. Išgyvenk 99 dienas ir daugiau.</p></div></div>
   <div class="overlay" id="pause-menu" hidden><div class="pause-card"><p class="eyebrow" id="pause-kicker">ŽAIDIMAS SUSTABDYTAS</p><h2>Pauzė</h2><p id="save-note">Žaidimas automatiškai išsaugotas.</p><p id="pause-goal" class="pause-goal"></p><p id="pause-difficulty" class="small"></p><button class="ui-button primary" id="resume">Tęsti</button><button class="ui-button" data-fullscreen>${FULLSCREEN_FACE}</button>${TOUCH_SETTINGS}<button class="ui-button" id="save-exit">Išsaugoti ir grįžti į meniu</button><p class="small keys-only">P · tęsti</p></div><aside class="pause-card pause-keys keys-only" aria-label="Valdymas"><p class="eyebrow">VALDYMAS</p>${KEY_GUIDE}</aside></div>
   <div class="overlay death" id="death-menu" hidden><div class="pause-card"><p class="eyebrow">IŠGYVENIMAS BAIGTAS</p><h2>Tu neišgyvenai.</h2><p id="death-cause" class="death-cause"></p><p id="death-days"></p><ul id="death-tallies" class="tallies"></ul><p id="next-goal"></p><button class="ui-button primary" id="restart">Naujas žaidimas</button><button class="ui-button" id="death-home">Pagrindinis meniu</button></div></div>
   <div class="overlay rescue" id="rescue-menu" hidden><div class="pause-card"><p class="eyebrow">PAGALBA ATVYKO</p><h2>Tu išgyvenai!</h2><p id="rescue-days"></p><ul id="rescue-tallies" class="tallies"></ul><button class="ui-button primary" id="play-on">Likti miške ir žaisti toliau</button><button class="ui-button" id="rescue-home">Pagrindinis meniu</button></div></div>
   <div id="turn-device" class="turn-device" role="status"><strong>Pasuk telefoną</strong><p>Žaidimas sustabdytas. Žaisti galima tik telefoną laikant horizontaliai.</p></div>
   <div id="loading" class="loading">Kuriamas miškas…</div>
  `,
    );
    el("new-game").addEventListener("click", handlers.start);
    el("continue-game").addEventListener("click", handlers.continueGame);
    el("resume").addEventListener("click", handlers.resume);
    el("pause").addEventListener("click", handlers.pause);
    el("save-exit").addEventListener("click", handlers.menu);
    el("death-home").addEventListener("click", handlers.menu);
    el("restart").addEventListener("click", handlers.restart);
    el("play-on").addEventListener("click", handlers.resume);
    el("rescue-home").addEventListener("click", handlers.menu);
    el("javelins").addEventListener("click", handlers.throwJavelin);
    for (const button of [el("audio-toggle"), el("touch-audio")])
      button.addEventListener("click", handlers.mute);
    for (const button of [el("quality"), el("touch-quality")])
      button.addEventListener("click", handlers.quality);
    el("touch-camera").addEventListener("click", handlers.camera);
    for (const button of container.querySelectorAll<HTMLButtonElement>(
      "[data-slot]",
    ))
      button.addEventListener("click", () =>
        handlers.slot(Number(button.dataset.slot) as Slot),
      );
    el("inventory-grid").addEventListener("click", (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>(
        "[data-index]",
      );
      if (target) handlers.select(Number(target.dataset.index));
    });
  }
  showMenu(record: number, save: State | null) {
    this.hideOverlays();
    el("menu").hidden = false;
    el("hud").hidden = true;
    el("record").textContent = String(record);
    el<HTMLButtonElement>("continue-game").disabled = !save;
    el("continue-game").textContent = save
      ? `Tęsti žaidimą · ${dayFrom(save.elapsed)} diena · ${DIFFICULTY_NAMES[save.difficulty]}`
      : "Tęsti žaidimą";
  }
  private hideOverlays() {
    for (const id of ["menu", "pause-menu", "death-menu", "rescue-menu"])
      el(id).hidden = true;
  }
  showPlaying() {
    this.hideOverlays();
    el("hud").hidden = false;
  }
  showPause({ isSaved, isShared, isGuest }: PauseInfo) {
    el("pause-menu").hidden = false;
    el("pause-kicker").textContent = isShared
      ? "ŽAIDIMAS NESUSTOJA – DRAUGAI ŽAIDŽIA TOLIAU"
      : "ŽAIDIMAS SUSTABDYTAS";
    el("save-exit").textContent = isGuest
      ? "Palikti kambarį"
      : "Išsaugoti ir grįžti į meniu";
    if (isGuest)
      el("save-note").textContent =
        "Pasaulį saugo kambario šeimininkas. Grįžęs rasi savo maišą.";
    else
      el("save-note").textContent = isSaved
        ? "Žaidimas automatiškai išsaugotas."
        : "Nepavyko išsaugoti – naršyklės saugykla pilna arba uždrausta.";
  }
  /** Marks the side of the screen that the blow came from. */
  showHurt(damage: number, bearing: number) {
    const strength = Math.min(1, 0.45 + damage / 40);
    const reach = 46;
    const hurt = el("hurt");
    hurt.style.setProperty("--x", 50 + Math.sin(bearing) * reach + "%");
    hurt.style.setProperty("--y", 50 - Math.cos(bearing) * reach + "%");
    hurt.animate([{ opacity: strength }, { opacity: 0 }], {
      duration: 650,
      easing: "ease-out",
    });
  }
  loading(active: boolean) {
    el("loading").hidden = !active;
  }
  error(message: string) {
    el("loading").hidden = false;
    el("loading").textContent = message;
  }
  quality(value: string) {
    el("quality").textContent = el("touch-quality").textContent =
      "Grafika: " + value;
  }
  mute(muted: boolean) {
    el("audio-state").textContent = el("touch-audio").textContent = muted
      ? "Garsas išjungtas"
      : "Garsas";
  }
  private nameControls(text: string) {
    return this.touchMode.isActive ? nameTouchButtons(text) : nameKeys(text);
  }
  private showKits({ state }: Simulation) {
    const { kit, kits } = state.player;
    const count = kits[kit];
    const icon = ICONS[count ? kit : "hammer"];
    if (el("kit-icon").innerHTML !== icon) el("kit-icon").innerHTML = icon;
    el("kit-name").textContent = count
      ? `${STRUCTURE_NAMES[kit].split(" ").at(-1)} ×${count}`
      : "Statyba";
    el("planks").hidden = !isTableBuilt(state);
    el("plank-count").textContent = String(state.planks);
  }
  private showJavelins({ state }: Simulation) {
    const { javelins } = state.player;
    el("javelins").hidden = !javelins;
    el("javelin-count").textContent = `Ietys ×${javelins}`;
  }
  private showGarments({ state }: Simulation) {
    for (const icon of this.container.querySelectorAll<HTMLElement>(
      "[data-garment]",
    ))
      icon.hidden = !wears(state.player, icon.dataset.garment as GarmentKind);
  }
  private noticeOf(event: GameEvent, state: State) {
    const { message, tone, speakerId } = event;
    const node = document.createElement("p");
    node.className = tone;
    if (!speakerId) {
      node.textContent = this.nameControls(message);
      return node;
    }
    const name = document.createElement("b");
    name.textContent = speakerOf(state, speakerId) + ": ";
    node.append(name, message);
    return node;
  }
  update(sim: Simulation, fps: number, pointerLocked: boolean) {
    const s = sim.state,
      p = s.player;
    el("day").textContent = String(sim.day);
    const isStorm = isStormy(s);
    el("phase").textContent =
      (sim.night ? NIGHT_NAMES[nightKind(s)] : "Diena") +
      (isStorm ? " · Audra" : "");
    el("day-progress").style.width =
      ((s.elapsed % DAY_SECONDS) / DAY_SECONDS) * 100 + "%";
    el("day-time").textContent =
      formatTime(s.elapsed % DAY_SECONDS) + " / " + formatTime(DAY_SECONDS);
    const campDistance = radius(p.position);
    const arrow = el("compass-arrow");
    arrow.style.transform =
      "rotate(" + screenBearing(p.position, { x: 0, z: 0 }, p.yaw) + "rad)";
    arrow.style.visibility = campDistance < 0.25 ? "hidden" : "visible";
    el("camp-distance").textContent =
      "LAUŽAS · " + Math.round(campDistance) + " m";
    el("compass-label").textContent = headingLabel(p.yaw);
    el("health").textContent = Math.ceil(p.hp) + " / " + MAX_HP;
    el("health-bar").style.width = (p.hp / MAX_HP) * 100 + "%";
    el("stamina").hidden = !CONFIG.difficulties[s.difficulty].hasStamina;
    el("stamina-bar").style.width = (p.stamina / MAX_STAMINA) * 100 + "%";
    el("stamina-bar").classList.toggle("exhausted", p.exhausted);
    const weakness = Math.max(0, 1 - p.hp / (MAX_HP * LOW_HEALTH));
    el("vignette").style.setProperty("--weakness", weakness.toFixed(2));
    const isCold = p.condition === "up" && isFreezing(p, s);
    el("frost").classList.toggle("cold", isCold);
    el("fuel").textContent = s.fuel > 0 ? formatTime(s.fuel) : "UŽGESĘS";
    el("fuel-bar").style.width =
      Math.min(100, (s.fuel / NIGHT_SECONDS) * 100) + "%";
    el("safe-status").textContent = isCold
      ? "ŠALTA · sveikata mažėja"
      : s.fuel <= 0
        ? "Apsaugos nėra"
        : sim.safe
          ? "SAUGU · teritorija " + sim.radius.toFixed(1) + " m"
          : "Už saugios teritorijos · " + sim.radius.toFixed(1) + " m";
    el("crouching").hidden = !p.isCrouching;
    el("danger").hidden = sim.predatorDistance === null;
    const target = sim.target();
    const chest = target?.kind === "chest" ? target.chest : null;
    const loot =
      chest &&
      s.openedChests.includes(chest.id) &&
      !s.lootedChests.includes(chest.id)
        ? chest.loot
        : null;
    const preview = el("loot-preview");
    preview.hidden = !loot;
    if (loot) {
      const icon = loot.kind === "resource" ? loot.resource : loot.tool;
      const detail =
        loot.kind === "resource"
          ? useOf(loot.resource)
          : p[loot.tool] >= loot.level
            ? "Jau turi tokio arba geresnio lygio"
            : "Atnaujins įrangą";
      const html =
        '<div class="loot-icon">' +
        ICONS[icon] +
        "</div><div><small>SKRYNIOJE</small><strong>" +
        lootName(loot) +
        "</strong><span>" +
        detail +
        '</span><span class="keys-only"><kbd>E</kbd> paimti</span></div>';
      if (preview.innerHTML !== html) preview.innerHTML = html;
    }
    const selected = p.inventory[p.selected];
    el("selected-item").textContent = selected
      ? `${RESOURCE_NAMES[selected]} · ${useOf(selected)}`
      : "Maišas tuščias";
    el("target").textContent = loot
      ? ""
      : this.nameControls(
          (target?.kind !== "crate" && buildLabel(sim)) ||
            targetLabel(target, sim),
        ) ||
        (pointerLocked || this.touchMode.isActive
          ? ""
          : "Spustelk žaidimą, kad valdytum pele");
    const camera = p.thirdPerson ? "3 asmuo" : "1 asmuo";
    el("fps").textContent = Math.round(fps) + " FPS · " + camera;
    el("touch-camera").textContent = "Kamera: " + camera;
    el("axe-level").textContent = p.axe + " lygis";
    el("spear-level").textContent = p.spear ? p.spear + " lygis" : "Nėra";
    el("bag-level").textContent = p.bag + " lygis";
    this.showKits(sim);
    this.showJavelins(sim);
    this.showGarments(sim);
    el("bag-count").textContent = p.inventory.length + " / " + sim.capacity;
    for (const slot of this.container.querySelectorAll<HTMLElement>(
      "[data-slot]",
    )) {
      slot.classList.toggle("selected", Number(slot.dataset.slot) === p.slot);
      slot.classList.toggle(
        "unavailable",
        (Number(slot.dataset.slot) === 2 && !p.spear) ||
          (Number(slot.dataset.slot) === 4 && !p.kits[p.kit]),
      );
    }
    const key = p.inventory.join(",") + "|" + p.selected + "|" + sim.capacity;
    if (key !== this.lastInventory) {
      this.lastInventory = key;
      el("inventory-grid").innerHTML = Array.from(
        { length: sim.capacity },
        (_, i) => {
          const kind = p.inventory[i] as ResourceKind | undefined;
          return (
            '<button class="inventory-cell ' +
            (i === p.selected ? "active" : "") +
            '" data-index="' +
            i +
            '" title="' +
            (kind ? `${RESOURCE_NAMES[kind]} · ${useOf(kind)}` : "Tuščia") +
            '">' +
            (kind
              ? ICONS[kind] +
                '<span class="sr-only">' +
                RESOURCE_NAMES[kind] +
                "</span>"
              : "") +
            "</button>"
          );
        },
      ).join("");
    }
    const notices = sim.events
      .filter(
        ({ at, playerId }) =>
          s.elapsed - at < MESSAGE_SECONDS && (!playerId || playerId === p.id),
      )
      .slice(-SHOWN_MESSAGES)
      .map((event) => this.noticeOf(event, s));
    el("messages").replaceChildren(...notices);
  }
}
