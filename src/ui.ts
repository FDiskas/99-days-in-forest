import {
  DAY_SECONDS,
  DAYLIGHT_SECONDS,
  FUEL_SECONDS,
  MAX_HP,
  MAX_STAMINA,
  NIGHT_SECONDS,
  RESOURCE_NAMES,
  STRUCTURE_NAMES,
  TABLE_LOGS,
} from "./domain/constants";
import { screenBearing, headingLabel, radius } from "./domain/math";
import type { Simulation } from "./domain/simulation";
import { lootName } from "./domain/rules";
import { isCold, isStormy } from "./domain/weather";
import { isTableBuilt } from "./domain/structures";
import type { ResourceKind, Slot, Target } from "./domain/types";
export const ICONS = {
  axe: '<svg viewBox="0 0 32 32"><path d="M7 27 23 7" stroke-width="4"/><path d="m18 4 9 2 3 6-7 5-7-6z" fill="currentColor"/></svg>',
  spear:
    '<svg viewBox="0 0 32 32"><path d="M6 28 24 8" stroke-width="3"/><path d="m19 5 10-3-3 10-5 2z" fill="currentColor"/></svg>',
  bag: '<svg viewBox="0 0 32 32"><path d="M10 10h12l4 15H6l4-15zm2 0V6h8v4M10 18h12" stroke-width="2.4"/></svg>',
  log: '<svg viewBox="0 0 32 32"><path d="m5 21 15-13 7 9-15 13z" fill="currentColor"/><ellipse cx="9" cy="25" rx="5" ry="6" fill="#aa8254" stroke="#dac49a"/></svg>',
  coal: '<svg viewBox="0 0 32 32"><path d="m3 17 6-10 13-2 7 12-8 12H9z" fill="#626a70" stroke="#9ba0a2"/></svg>',
  gas: '<svg viewBox="0 0 32 32"><path d="M8 9h16v20H8z" fill="#b9523c"/><path d="M11 9V4h10v5M10 12l12 12M22 12 10 24" stroke="#e8aa80" stroke-width="2"/></svg>',
  seed: '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="18" rx="8" ry="11" fill="#d2a951"/><path d="M16 8V3m0 7c-8-4-7-8-7-8" stroke="#9ac777" stroke-width="2"/></svg>',
  fire: '<svg viewBox="0 0 32 32"><path d="M17 2c2 10 12 12 11 20a12 12 0 0 1-24 0c0-6 4-9 7-14-1 6 1 7 3 8 4-4 4-9 3-14" fill="currentColor"/></svg>',
  fence:
    '<svg viewBox="0 0 32 32"><path d="M4 28V9l3-5 3 5v19zm9 0V9l3-5 3 5v19zm9 0V9l3-5 3 5v19z" fill="currentColor"/><path d="M2 14h28M2 22h28" stroke-width="2"/></svg>',
  gate: '<svg viewBox="0 0 32 32"><path d="M3 29V5m26 24V5M2 5h28" stroke-width="3"/><path d="M6 11h9v17H6zm11 0h9v17h-9z" fill="currentColor"/><path d="m7 27 7-15m4 0 7 15" stroke="#17231b" stroke-width="1.6"/></svg>',
  torch:
    '<svg viewBox="0 0 32 32"><path d="M16 30V15" stroke-width="4"/><path d="M16 2c1 5 6 6 6 10a6 6 0 0 1-12 0c0-3 3-4 6-10z" fill="#edbf5d"/></svg>',
  tower:
    '<svg viewBox="0 0 32 32"><path d="M8 30 10 13m14 17-2-17M9 22l14 7m0-7L9 29" stroke-width="2.4"/><path d="M6 13h20V8H6zM7 8V3m9 5V3m9 5V3" fill="currentColor" stroke-width="2.4"/></svg>',
  hammer:
    '<svg viewBox="0 0 32 32"><path d="m6 28 13-15" stroke-width="4"/><path d="m13 6 7-3 9 8-4 5-3-2-3 3-6-6 3-2z" fill="currentColor"/></svg>',
  heart:
    '<svg viewBox="0 0 32 32"><path d="M16 28 4 16C-4 6 10-1 16 9 22-1 36 6 28 16Z" fill="currentColor"/></svg>',
  compass:
    '<svg viewBox="0 0 32 32"><path d="M16 2 25 27 16 22 7 27z" fill="currentColor"/></svg>',
};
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
  slot: (slot: Slot) => void;
  select: (index: number) => void;
  restart: () => void;
};
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const formatTime = (seconds: number) =>
  Math.floor(seconds / 60) +
  ":" +
  String(Math.floor(seconds % 60)).padStart(2, "0");
const LOW_HEALTH = 0.4;
function workshopLabel(kind: "table" | "grinder", { state }: Simulation) {
  const logs = state.player.inventory.filter((item) => item === "log").length;
  if (kind === "table" && isTableBuilt(state)) return "E · Gaminti";
  if (kind === "grinder")
    return logs
      ? `E · Įmesti malką į lentpjūvę (turi ${logs})`
      : "Lentpjūvei reikia malkų";
  const progress = `${state.tableLogs}/${TABLE_LOGS}`;
  return logs
    ? `E · Įmesti malką stalui · ${progress}`
    : `Stalo brėžinys · trūksta malkų · ${progress}`;
}
/** What the next click builds, or why it cannot. */
function buildLabel({ state, workshop }: Simulation) {
  const { player } = state;
  if (player.slot !== 4 || !player.kits[player.kit]) return "";
  const { problem } = workshop.preview(player.kit, player);
  return (
    problem ?? `Pelė · Pastatyti: ${STRUCTURE_NAMES[player.kit]} · G · Išmesti`
  );
}
export function targetLabel(target: Target | null, sim: Simulation) {
  if (!target) return "";
  switch (target.kind) {
    case "fire":
      return sim.state.player.inventory.length
        ? (sim.state.fuel > 0
            ? "E / Q · Papildyti laužą"
            : "E / Q · Užkurti laužą") +
            " · " +
            RESOURCE_NAMES[
              sim.state.player.inventory[sim.state.player.selected]!
            ]
        : "Laužui reikia kuro: malkų, anglies, degalų ar sėklų";
    case "table":
    case "grinder":
      return workshopLabel(target.kind, sim);
    case "structure":
      return (
        "X · Išardyti: " +
        STRUCTURE_NAMES[target.structure.kind] +
        (target.structure.kind === "tower" ? " · W prie kopėčių – lipti" : "")
      );
    case "crate":
      return `E · Paimti dėžę: ${STRUCTURE_NAMES[target.crate.kind]}`;
    case "resource":
      return (
        "E · Paimti " +
        RESOURCE_NAMES[target.resource.kind] +
        " (" +
        sim.state.player.inventory.length +
        "/" +
        sim.capacity +
        ")"
      );
    case "chest": {
      const chest = target.chest,
        loot = chest.loot;
      if (!sim.state.openedChests.includes(chest.id))
        return "E · Atidaryti skrynią";
      return (
        "E · Paimti " +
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
        (target.tree.large ? "Didelis medis" : "Medis") +
        " · " +
        (sim.state.treeHp[target.tree.id] ?? target.tree.hp) +
        "/" +
        target.tree.hp +
        " HP · Pelė"
      );
    case "companion":
      return `E · Padėti atsikelti: ${target.player.name}`;
    case "enemy":
      return (
        {
          wolf: "Vilkas",
          alpha: "Alpha vilkas",
          bear: "Meška",
          human: "Laukinis žmogus",
        }[target.enemy.kind] +
        " · " +
        Math.ceil(target.enemy.hp) +
        " HP · Pelė"
      );
  }
}
export class UI {
  private lastInventory = "";
  private container: HTMLElement;
  constructor(container: HTMLElement, handlers: Handlers) {
    this.container = container;
    container.insertAdjacentHTML(
      "beforeend",
      `
   <div id="hud" hidden>
    <div id="vignette"></div><div id="frost"></div><div id="hurt"></div>
    <div class="top-left"><p class="eyebrow">IŠGYVENIMAS</p><div class="day-row"><span id="day">1</span><div><strong>DIENA</strong><small id="phase">Diena</small></div></div><div class="daytrack"><span id="day-progress"></span><i style="left:${(DAYLIGHT_SECONDS / DAY_SECONDS) * 100}%"></i></div><p class="small" id="day-time">0:00</p></div>
    <div class="compass" id="compass"><div class="compass-heading"><span class="compass-icon" id="compass-arrow">${ICONS.compass}</span><span id="camp-distance">LAUŽAS · 5 m</span></div><div id="compass-label">N · E · S · W</div></div>
    <div class="top-right"><button class="ui-button compact" id="audio-toggle" aria-label="Įjungti arba išjungti garsą">Garsas</button><button class="ui-button compact" id="pause" aria-label="Pauzė">Pauzė · P</button><button class="ui-button compact" id="quality" title="K - keisti grafikos kokybe">Grafika: Auto</button><div id="fps"></div></div>
    <div id="crouching" class="crouching" hidden><strong>TUPI</strong> Priešai pastebi iš dvigubai mažesnio atstumo · Ctrl – atsistoti</div><div id="danger" hidden>PLĖŠRŪNAS UŽUODŽIA TAVE</div><div class="crosshair"><i></i><i></i></div><div id="target" class="target"></div><div id="loot-preview" class="loot-preview" hidden></div>
    <div class="messages" id="messages" aria-live="polite"></div>
    <div class="bottom-left">
     <div class="status-label"><span class="icon health">${ICONS.heart}</span><span>SVEIKATA</span><strong id="health">100 / 100</strong></div><div class="meter"><div id="health-bar" class="health-bar"></div></div>
     <div class="stamina"><span>IŠTVERMĖ</span><div class="meter"><div id="stamina-bar" class="stamina-bar"></div></div></div>
     <div class="status-label"><span class="icon fire">${ICONS.fire}</span><span>LAUŽAS</span><strong id="fuel">UŽGESĘS</strong></div><div class="meter"><div id="fuel-bar" class="fuel-bar"></div></div><p id="safe-status" class="small">Ugnis nedega</p>
    </div>
    <div class="hotbar" aria-label="Įrankiai"><button class="slot" data-slot="1"><span class="key">1</span>${ICONS.axe}<small id="axe-level">I lygis</small></button><button class="slot" data-slot="2"><span class="key">2</span>${ICONS.spear}<small id="spear-level">Nėra</small></button><button class="slot" data-slot="3"><span class="key">3</span>${ICONS.bag}<small id="bag-level">I lygis</small></button><button class="slot" data-slot="4"><span class="key">4</span><span id="kit-icon">${ICONS.hammer}</span><small id="kit-name">Statyba</small></button></div>
    <div id="bag" class="inventory"><div class="inventory-title"><span>MAIŠAS</span><strong id="bag-count">0 / 5</strong></div><div id="inventory-grid"></div><p id="selected-item" class="selected-item"></p><p id="planks" class="planks" hidden><span>Lentos prie stalo</span><strong id="plank-count">0</strong></p><p class="small"><kbd>R</kbd> pasirinkti · <kbd>G</kbd> išmesti<br><kbd>Q</kbd> laužas · <kbd>F</kbd> sodinti · <kbd>X</kbd> ardyti</p></div>
   </div>
   <div class="overlay" id="menu"><div class="menu-card"><div class="menu-kicker"><span class="tiny-fire">${ICONS.fire}</span> MIŠKO IŠGYVENIMAS</div><h1>99 <span>DIENOS</span><br>MIŠKE</h1><p class="tagline">Kol dega ugnis, dar turi vilties.</p><div class="menu-actions"><button class="ui-button primary" id="new-game">Naujas žaidimas</button><button class="ui-button" id="continue-game">Tęsti žaidimą</button></div><p class="record">REKORDAS <strong id="record">0</strong> DIENŲ</p><div class="divider"></div><div class="controls"><div><kbd>W A S D</kbd> Judėti</div><div><kbd>SHIFT</kbd> Bėgti</div><div><kbd>TARPAS</kbd> Pašokti</div><div><kbd>CTRL</kbd> Atsitūpti / atsistoti</div><div><kbd>PELĖ</kbd> Žvalgytis / kirsti</div><div><kbd>E</kbd> Paimti / laužas</div><div><kbd>1 2 3</kbd> Įrankiai</div><div><kbd>4</kbd> Statyti</div><div><kbd>X</kbd> Išardyti statinį</div><div><kbd>C</kbd> Keisti kamerą</div><div><kbd>F</kbd> Sodinti sėklą</div><div><kbd>R / G</kbd> Pasirinkti / išmesti</div><div><kbd>P / ESC</kbd> Pauzė</div><div><kbd>Q</kbd> Papildyti laužą</div><div><kbd>K</kbd> Grafikos kokybė</div></div><p class="small">Viena para – ${DAY_SECONDS / 60} min. Išgyvenk 99 dienas ir daugiau.</p></div></div>
   <div class="overlay" id="pause-menu" hidden><div class="pause-card"><p class="eyebrow" id="pause-kicker">ŽAIDIMAS SUSTABDYTAS</p><h2>Pauzė</h2><p id="save-note">Žaidimas automatiškai išsaugotas.</p><button class="ui-button primary" id="resume">Tęsti</button><button class="ui-button" id="save-exit">Išsaugoti ir grįžti į meniu</button><p class="small">P / ESC · tęsti</p></div></div>
   <div class="overlay death" id="death-menu" hidden><div class="pause-card"><p class="eyebrow">IŠGYVENIMAS BAIGTAS</p><h2>Tu neišgyvenai.</h2><p id="death-days"></p><button class="ui-button primary" id="restart">Naujas žaidimas</button><button class="ui-button" id="death-home">Pagrindinis meniu</button></div></div>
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
    el("audio-toggle").addEventListener("click", handlers.mute);
    el("quality").addEventListener("click", handlers.quality);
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
  showMenu(record: number, hasSave: boolean) {
    el("menu").hidden = false;
    el("hud").hidden = el("pause-menu").hidden = el("death-menu").hidden = true;
    el("record").textContent = String(record);
    el<HTMLButtonElement>("continue-game").disabled = !hasSave;
  }
  showPlaying() {
    el("menu").hidden =
      el("pause-menu").hidden =
      el("death-menu").hidden =
        true;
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
  showDeath(days: number, record: number) {
    el("death-menu").hidden = false;
    el("death-days").textContent =
      "Išgyventa " + days + " parų. Rekordas: " + record + ".";
    el("hud").hidden = true;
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
    el("quality").textContent = "Grafika: " + value;
  }
  mute(muted: boolean) {
    el("audio-toggle").textContent = muted ? "Garsas išjungtas" : "Garsas";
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
  update(sim: Simulation, fps: number, pointerLocked: boolean) {
    const s = sim.state,
      p = s.player;
    el("day").textContent = String(sim.day);
    const isStorm = isStormy(s);
    el("phase").textContent =
      (sim.night ? "Naktis" : "Diena") + (isStorm ? " · Audra" : "");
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
    el("stamina-bar").style.width = (p.stamina / MAX_STAMINA) * 100 + "%";
    el("stamina-bar").classList.toggle("exhausted", p.exhausted);
    const weakness = Math.max(0, 1 - p.hp / (MAX_HP * LOW_HEALTH));
    el("vignette").style.setProperty("--weakness", weakness.toFixed(2));
    el("frost").classList.toggle("cold", isCold(s) && p.condition === "up");
    el("fuel").textContent = s.fuel > 0 ? formatTime(s.fuel) : "UŽGESĘS";
    el("fuel-bar").style.width =
      Math.min(100, (s.fuel / NIGHT_SECONDS) * 100) + "%";
    el("safe-status").textContent =
      s.fuel <= 0
        ? isCold(s)
          ? "ŠALTA · sveikata mažėja"
          : "Apsaugos nėra"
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
          ? "+" + formatTime(FUEL_SECONDS[loot.resource]) + " min. ugnies"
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
        "</span><kbd>E</kbd> paimti</div>";
      if (preview.innerHTML !== html) preview.innerHTML = html;
    }
    const selected = p.inventory[p.selected];
    el("selected-item").textContent = selected
      ? RESOURCE_NAMES[selected] +
        " · +" +
        formatTime(FUEL_SECONDS[selected]) +
        " min."
      : "Maišas tuščias";
    el("target").textContent = loot
      ? ""
      : (target?.kind !== "crate" && buildLabel(sim)) ||
        targetLabel(target, sim) ||
        (!pointerLocked ? "Spustelk žaidimą, kad valdytum pele" : "");
    el("fps").textContent =
      Math.round(fps) + " FPS · " + (p.thirdPerson ? "3 asmuo" : "1 asmuo");
    el("axe-level").textContent = p.axe + " lygis";
    el("spear-level").textContent = p.spear ? p.spear + " lygis" : "Nėra";
    el("bag-level").textContent = p.bag + " lygis";
    this.showKits(sim);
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
            (kind
              ? RESOURCE_NAMES[kind] +
                " · " +
                formatTime(FUEL_SECONDS[kind]) +
                " min."
              : "Tuščia") +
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
          s.elapsed - at < 7 && (!playerId || playerId === p.id),
      )
      .slice(-3)
      .map((e) => {
        const node = document.createElement("p");
        node.className = e.tone;
        node.textContent = e.message;
        return node;
      });
    el("messages").replaceChildren(...notices);
  }
}
