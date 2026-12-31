import { ICONS } from "./icons";
import type { TouchMode } from "./touch/touch-mode";
/** The inside of every button that has the attribute `data-fullscreen`. */
export const FULLSCREEN_FACE = `<span class="icon">${ICONS.expand}</span><span class="fullscreen-label">Visas ekranas</span>`;
const HELP = `
  <div class="overlay fullscreen-help" id="fullscreen-help" role="dialog" aria-labelledby="fullscreen-title" hidden>
    <div class="pause-card">
      <h2 id="fullscreen-title">Visas ekranas</h2>
      <p>Ši naršyklė neleidžia puslapiui užimti viso ekrano. Pridėk žaidimą prie pradžios ekrano ir paleisk iš ten.</p>
      <p><strong>iPhone:</strong> Bendrinti → Įtraukti į pradžios ekraną.<br><strong>Android:</strong> naršyklės meniu → Pridėti prie pagrindinio ekrano.</p>
      <button class="ui-button primary" id="close-fullscreen-help">Supratau</button>
    </div>
  </div>`;
/** The types of TypeScript lack this method, because not every browser has it. */
type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: "landscape") => Promise<void>;
};
const isInstalled = matchMedia(
  "(display-mode: standalone), (display-mode: fullscreen)",
).matches;
export class Fullscreen {
  private readonly buttons: NodeListOf<HTMLElement>;
  constructor(
    container: HTMLElement,
    private touchMode: TouchMode,
    private onHelp: () => void,
  ) {
    container.insertAdjacentHTML("beforeend", HELP);
    this.buttons = container.querySelectorAll("[data-fullscreen]");
    for (const button of this.buttons) {
      button.hidden = isInstalled;
      button.addEventListener("click", () => void this.toggle());
    }
    this.help
      .querySelector("button")!
      .addEventListener("click", () => (this.help.hidden = true));
    document.addEventListener("fullscreenchange", () => this.showState());
    this.showState();
  }
  private get help() {
    return document.getElementById("fullscreen-help")!;
  }
  private async toggle() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    try {
      await document.documentElement.requestFullscreen({
        navigationUI: "hide",
      });
    } catch {
      this.onHelp();
      this.help.hidden = false;
      return;
    }
    if (this.touchMode.isActive) await this.holdLandscape();
  }
  private async holdLandscape() {
    try {
      await (screen.orientation as LockableOrientation).lock?.("landscape");
    } catch {
      /* the player turns the device by hand */
    }
  }
  private showState() {
    const label = document.fullscreenElement ? "Mažas langas" : "Visas ekranas";
    for (const button of this.buttons) {
      button.setAttribute("aria-label", label);
      button.querySelector(".fullscreen-label")!.textContent = label;
    }
  }
}
