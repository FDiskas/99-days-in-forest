import {
  DOWN_SECONDS,
  MAX_HP,
  RETURN_HP,
  REVIVE_SECONDS,
} from "./domain/constants";
import { distance, screenBearing } from "./domain/math";
import { isUp, MAX_PLAYERS, playerById, watchedFriend } from "./domain/players";
import type { Player, State } from "./domain/types";
import { MAX_NAME_LENGTH } from "./net/protocol";
import { cleanRoomCode, isRoomCode } from "./net/room-code";
import { ICONS } from "./icons";
export type PartyHandlers = {
  createRoom: (name: string) => void;
  joinRoom: (name: string, code: string) => void;
  invite: (name: string) => void;
};
const COPIED_MILLISECONDS = 1600;
const CODE_PARAMETER = "room";
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const MENU_PANEL = `
  <section class="party" aria-labelledby="party-title">
    <h2 id="party-title">Žaisti su draugais <small>iki ${MAX_PLAYERS} žaidėjų</small></h2>
    <label class="party-field">Tavo vardas<input id="player-name" maxlength="${MAX_NAME_LENGTH}" autocomplete="off" spellcheck="false"></label>
    <div class="party-row">
      <button class="ui-button" id="create-room">Kurti kambarį</button>
      <form id="join-form"><input id="room-code-input" aria-label="Kambario kodas" placeholder="KODAS" maxlength="8" autocomplete="off" spellcheck="false"><button class="ui-button" id="join-room">Prisijungti</button></form>
    </div>
    <p id="party-status" class="party-status" role="status"></p>
  </section>`;
const PAUSE_PANEL = `
  <div class="room" id="room">
    <button class="ui-button" id="invite">Pakviesti draugų</button>
    <div id="room-info" hidden><p class="small">KAMBARIO KODAS</p><strong id="room-code"></strong><button class="ui-button compact" id="copy-link">Kopijuoti nuorodą</button></div>
    <p id="room-status" class="party-status" role="status"></p>
  </div>`;
const RESCUE_PANEL = `<div id="rescue" class="rescue" hidden></div>`;
const HUD_PANELS = `
  <div id="team" class="team" hidden></div>
  <div id="fallen" class="fallen" hidden><strong id="fallen-title"></strong><p id="fallen-text"></p><div class="meter"><div id="fallen-bar"></div></div></div>`;
const linkTo = (code: string) => {
  const url = new URL(location.href);
  url.searchParams.set(CODE_PARAMETER, code);
  return url.href;
};
/** Everything on the screen that exists only for a shared game. */
export class PartyUI {
  private code: string | null = null;
  constructor(handlers: PartyHandlers, name: string) {
    document
      .querySelector("#menu .menu-actions")!
      .insertAdjacentHTML("afterend", MENU_PANEL);
    el("save-exit").insertAdjacentHTML("beforebegin", PAUSE_PANEL);
    el("hud").insertAdjacentHTML("beforeend", HUD_PANELS);
    el("compass").insertAdjacentHTML("beforeend", RESCUE_PANEL);
    const nameInput = el<HTMLInputElement>("player-name");
    const codeInput = el<HTMLInputElement>("room-code-input");
    nameInput.value = name;
    codeInput.value = cleanRoomCode(
      new URLSearchParams(location.search).get(CODE_PARAMETER) ?? "",
    );
    el("create-room").addEventListener("click", () =>
      handlers.createRoom(nameInput.value),
    );
    el("join-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const code = cleanRoomCode(codeInput.value);
      if (isRoomCode(code)) handlers.joinRoom(nameInput.value, code);
      else this.status("Kodą sudaro 6 raidės ir skaitmenys.");
    });
    el("invite").addEventListener("click", () =>
      handlers.invite(nameInput.value),
    );
    el("copy-link").addEventListener("click", () => void this.copyLink());
  }
  /** Shows progress or a problem beside the buttons that caused it. */
  status(message: string) {
    el("party-status").textContent = el("room-status").textContent = message;
  }
  /** Guests see no code of their own, so they cannot open a second room. */
  showRoom({ code, isGuest }: { code: string | null; isGuest: boolean }) {
    this.code = code;
    el("room").hidden = isGuest;
    el("invite").hidden = code !== null;
    el("room-info").hidden = code === null;
    el("room-code").textContent = code ?? "";
    this.status("");
  }
  update(state: State) {
    this.updateTeam(state);
    this.updateRescue(state);
    this.updateFallen(state);
  }
  /** Leads to every fallen friend, just like the compass above leads to the fire. */
  private updateRescue({ player, companions }: State) {
    const fallen = companions.filter(
      ({ isConnected, condition }) => isConnected && condition === "down",
    );
    const rows = isUp(player)
      ? fallen.map((friend) => rescueRow(friend, player))
      : [];
    el("rescue").hidden = !rows.length;
    el("rescue").replaceChildren(...rows);
  }
  private updateTeam({ player, companions }: State) {
    const friends = companions.filter((companion) => companion.isConnected);
    const team = el("team");
    team.hidden = !friends.length && !this.code;
    if (team.hidden) return;
    const rows = friends.map((friend) => teamRow(friend, player));
    if (this.code) rows.push(note(`Kambarys ${this.code}`));
    team.replaceChildren(...rows);
  }
  private updateFallen(state: State) {
    const { player } = state;
    const patient = state.companions.find(
      ({ helperId }) => helperId === player.id,
    );
    const notice =
      player.condition === "up"
        ? patient && helpNotice(`Keli: ${patient.name}`, patient)
        : fallenNotice(player, state);
    el("fallen").hidden = !notice;
    if (!notice) return;
    el("fallen-title").textContent = notice.title;
    el("fallen-text").textContent = notice.text;
    el("fallen-bar").style.width = notice.share * 100 + "%";
  }
  private async copyLink() {
    if (!this.code) return;
    const button = el("copy-link");
    try {
      await navigator.clipboard.writeText(linkTo(this.code));
      button.textContent = "Nukopijuota";
    } catch {
      button.textContent = "Nepavyko – perrašyk kodą";
    }
    setTimeout(
      () => (button.textContent = "Kopijuoti nuorodą"),
      COPIED_MILLISECONDS,
    );
  }
}
type Notice = { title: string; text: string; share: number };
const helpNotice = (title: string, { revival }: Player): Notice => ({
  title,
  text: "Likite vienas šalia kito.",
  share: revival / REVIVE_SECONDS,
});
function fallenNotice(player: Player, state: State): Notice {
  if (player.condition === "out")
    return {
      title: "Lauki aušros",
      text: `Grįši auštant su ${RETURN_HP} sveikatos, jei degs laužas. Stebi: ${watchedFriend(state)?.name ?? "–"}.`,
      share: 0,
    };
  const helper = player.helperId && playerById(state, player.helperId);
  if (helper) return helpNotice(`${helper.name} kelia tave`, player);
  return {
    title: "Tu parkritai",
    text: `Draugas gali padėti dar ${Math.ceil(player.downTime)} s.`,
    share: player.downTime / DOWN_SECONDS,
  };
}
const metresTo = (friend: Player, { position }: Player) =>
  Math.round(distance(friend.position, position)) + " m";
/** Points where the player has to turn: up is straight ahead. */
function arrowTo(friend: Player, { position, yaw }: Player) {
  const arrow = document.createElement("i");
  arrow.className = "friend-arrow";
  arrow.innerHTML = ICONS.compass;
  arrow.style.transform = `rotate(${screenBearing(position, friend.position, yaw)}rad)`;
  return arrow;
}
function rescueRow(friend: Player, player: Player) {
  const row = document.createElement("div");
  row.className = "rescue-row";
  const text = document.createElement("span");
  text.textContent = `✚ ${friend.name} · ${metresTo(friend, player)} · ${Math.ceil(friend.downTime)} s`;
  row.append(arrowTo(friend, player), text);
  return row;
}
function placeOf(friend: Player, player: Player) {
  const place = document.createElement("small");
  if (friend.condition === "out") place.textContent = "laukia aušros";
  else place.append(metresTo(friend, player), arrowTo(friend, player));
  return place;
}
function teamRow(friend: Player, player: Player) {
  const row = document.createElement("div");
  row.className = "team-member " + friend.condition;
  const name = document.createElement("span");
  name.textContent = friend.name;
  const meter = document.createElement("div");
  meter.className = "meter";
  const health = document.createElement("div");
  health.className = "health-bar";
  health.style.width = (friend.hp / MAX_HP) * 100 + "%";
  meter.append(health);
  row.append(name, placeOf(friend, player), meter);
  return row;
}
function note(text: string) {
  const line = document.createElement("p");
  line.className = "small";
  line.textContent = text;
  return line;
}
