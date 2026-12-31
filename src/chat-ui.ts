import { MAX_CHAT_LENGTH } from "./domain/simulation";
import type { Gesture } from "./domain/types";
import { ICONS } from "./icons";
type Handlers = {
  say: (text: string) => void;
  gesture: (gesture: Gesture) => void;
};
const BUTTONS = `
  <div class="signals touch-only" aria-label="Ženklai draugams">
    <button data-signal="wave" aria-label="Pamojuoti">${ICONS.wave}</button>
    <button data-signal="point" aria-label="Parodyti pirštu">${ICONS.point}</button>
    <button data-signal="chat" aria-label="Rašyti">${ICONS.chat}</button>
  </div>`;
const FORM = `
  <form id="chat" class="chat" hidden autocomplete="off">
    <input id="chat-text" maxlength="${MAX_CHAT_LENGTH}" enterkeyhint="send"
      aria-label="Žinutė draugams" placeholder="Žinutė draugams…"/>
    <small class="keys-only"><kbd>ENTER</kbd> siųsti · tuščia žinutė uždaro</small>
  </form>`;
/** Words and signs for friends. The game goes on while somebody writes. */
export class ChatUI {
  private readonly hud = document.getElementById("hud")!;
  private readonly form: HTMLFormElement;
  private readonly field: HTMLInputElement;
  constructor(private readonly handlers: Handlers) {
    this.hud.insertAdjacentHTML("beforeend", BUTTONS + FORM);
    this.form = document.getElementById("chat") as HTMLFormElement;
    this.field = document.getElementById("chat-text") as HTMLInputElement;
    this.form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.send();
    });
    this.field.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.close();
    });
    this.field.addEventListener("blur", () => this.close());
    for (const button of this.hud.querySelectorAll<HTMLElement>(
      "[data-signal]",
    ))
      button.addEventListener("click", () =>
        this.press(button.dataset.signal!),
      );
  }
  private press(signal: string) {
    if (signal === "chat") this.open();
    else this.handlers.gesture(signal as Gesture);
  }
  private send() {
    const { value } = this.field;
    this.close();
    if (value.trim()) this.handlers.say(value);
  }
  /** Only a shared game has somebody who can read and see it. */
  setShared(isShared: boolean) {
    this.hud.classList.toggle("shared", isShared);
  }
  open() {
    this.form.hidden = false;
    this.field.focus();
  }
  close() {
    if (this.form.hidden) return;
    this.form.hidden = true;
    this.field.value = "";
    this.field.blur();
  }
}
