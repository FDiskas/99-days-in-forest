import type { Simulation } from "../domain/simulation";
import { ICONS } from "../icons";
import type { Input, InputHandlers } from "../input";
import { STICK_RADIUS, STANDING, steeringFrom } from "./stick";
import { touchActions } from "./touch-actions";
/** A swipe over a third of a usual phone turns the player by about 90 degrees. */
const LOOK_RADIANS_PER_PIXEL = 0.006;
/** The part of the screen, from the left, where a thumb walks and does not look around. */
const STICK_SHARE = 0.42;
/** The knob follows the thumb a little over the ring, to show the sprint. */
const KNOB_TRAVEL = STICK_RADIUS * 1.3;
type Command = keyof Pick<
  InputHandlers,
  | "jump"
  | "crouch"
  | "interact"
  | "feed"
  | "plant"
  | "drop"
  | "dismantle"
  | "throwJavelin"
>;
const BUTTONS: Record<Command, { label: string; icon: string }> = {
  jump: { label: "Šokti", icon: ICONS.jump },
  crouch: { label: "Tupėti", icon: ICONS.crouch },
  interact: { label: "Paimti", icon: ICONS.hand },
  feed: { label: "Į laužą", icon: ICONS.fire },
  plant: { label: "Sodinti", icon: ICONS.seed },
  drop: { label: "Išmesti", icon: ICONS.drop },
  dismantle: { label: "Ardyti", icon: ICONS.hammer },
  throwJavelin: { label: "Mesti", icon: ICONS.javelin },
};
const COMMANDS = Object.keys(BUTTONS) as Command[];
const face = (icon: string, label: string) =>
  `<span class="touch-icon">${icon}</span><small>${label}</small>`;
const button = (command: Command) =>
  `<button class="touch-button" data-command="${command}">${face(BUTTONS[command].icon, BUTTONS[command].label)}</button>`;
const LAYER = `
  <div id="touch-layer" class="touch-layer touch-only"><div id="stick" class="stick"><i></i></div></div>`;
const PAD = `
  <div id="touch-pad" class="touch-pad touch-only">
    <button class="touch-button" id="touch-attack" data-command="attack">${face(ICONS.axe, "Kirsti")}</button>
    ${COMMANDS.map(button).join("")}
  </div>`;
type Point = { x: number; y: number };
const pointOf = ({ clientX: x, clientY: y }: PointerEvent): Point => ({ x, y });
/** Changes the page only when the content is new, so that a pressed button stays the same. */
function fill(element: Element, html: string) {
  if (element.getAttribute("data-shown") === html) return;
  element.setAttribute("data-shown", html);
  element.innerHTML = html;
}
/** Thumbs on the screen give the same commands as the keyboard and the mouse. */
export class TouchControls {
  private readonly hud = document.getElementById("hud")!;
  private readonly stick: HTMLElement;
  private readonly attackButton: HTMLElement;
  private walking: { pointerId: number; start: Point } | null = null;
  private attackPointer: number | null = null;
  /** Fingers that turn the view, with their last places. */
  private readonly looking = new Map<number, Point>();
  constructor(
    private input: Input,
    private handlers: InputHandlers,
  ) {
    this.hud.insertAdjacentHTML("afterbegin", LAYER);
    this.hud.insertAdjacentHTML("beforeend", PAD);
    this.stick = document.getElementById("stick")!;
    this.attackButton = document.getElementById("touch-attack")!;
    const { hud } = this;
    // Browsers make no click for a second finger, so the buttons may not wait for it.
    hud.addEventListener("touchstart", (event) => event.preventDefault(), {
      passive: false,
    });
    hud.addEventListener("pointerdown", (event) => this.press(event));
    hud.addEventListener("pointermove", (event) => this.move(event));
    hud.addEventListener("pointerup", (event) => {
      this.lift(event);
      this.clickButton(event);
    });
    hud.addEventListener("pointercancel", (event) => this.lift(event));
    hud.addEventListener("contextmenu", (event) => event.preventDefault());
    addEventListener("blur", () => this.release());
  }
  /** Forgets every finger, for example because the game stops. */
  release() {
    this.looking.clear();
    this.letGoAttack();
    this.stopWalking();
  }
  update(sim: Simulation, { isCrafting }: { isCrafting: boolean }) {
    const actions = touchActions(sim);
    const verb = isCrafting ? "Uždaryti" : actions.interact;
    this.show("interact", verb !== null);
    if (verb) fill(this.find("interact"), face(ICONS.hand, verb));
    this.show("feed", actions.feed !== null);
    if (actions.feed)
      fill(this.find("feed"), face(ICONS[actions.feed], BUTTONS.feed.label));
    this.show("throwJavelin", actions.javelins > 0);
    fill(
      this.find("throwJavelin"),
      face(ICONS.javelin, `Mesti ${actions.javelins}`),
    );
    for (const command of ["plant", "drop", "dismantle"] as const)
      this.show(command, actions[command]);
    this.find("crouch").classList.toggle(
      "active",
      sim.state.player.isCrouching,
    );
    const { tool } = actions;
    const isBuilding = sim.state.player.slot === 4;
    this.attackButton.classList.toggle("unavailable", !tool);
    const label = isBuilding
      ? "Statyti"
      : tool === "spear"
        ? "Durti"
        : "Kirsti";
    fill(
      this.attackButton,
      face(ICONS[tool ?? (isBuilding ? "hammer" : "axe")], label),
    );
  }
  private find(command: Command) {
    return this.hud.querySelector<HTMLElement>(`[data-command="${command}"]`)!;
  }
  private show(command: Command, isUsable: boolean) {
    this.find(command).hidden = !isUsable;
  }
  private press(event: PointerEvent) {
    if (event.pointerType !== "touch" || !this.handlers.playing()) return;
    const target = event.target as Element;
    const command = target
      .closest("[data-command]")
      ?.getAttribute("data-command");
    if (command === "attack") this.startAttack(event);
    else if (command) this.handlers[command as Command]();
    else if (target.id === "touch-layer") this.touchForest(event);
  }
  private touchForest(event: PointerEvent) {
    const isStickSide = event.clientX < innerWidth * STICK_SHARE;
    if (isStickSide && !this.walking) this.startWalking(event);
    else this.looking.set(event.pointerId, pointOf(event));
  }
  private startAttack(event: PointerEvent) {
    this.attackPointer = event.pointerId;
    this.attackButton.classList.add("pressed");
    this.looking.set(event.pointerId, pointOf(event));
    this.input.held = true;
    this.handlers.attack();
  }
  private startWalking(event: PointerEvent) {
    const start = pointOf(event);
    this.walking = { pointerId: event.pointerId, start };
    this.stick.classList.add("active");
    this.stick.style.left = `${start.x - STICK_RADIUS}px`;
    this.stick.style.top = `${start.y - STICK_RADIUS}px`;
  }
  private move(event: PointerEvent) {
    const { pointerId } = event;
    const now = pointOf(event);
    if (this.walking?.pointerId === pointerId) {
      const { start } = this.walking;
      this.steer(now.x - start.x, now.y - start.y);
    }
    const last = this.looking.get(pointerId);
    if (!last) return;
    this.looking.set(pointerId, now);
    this.input.turn(
      (now.x - last.x) * LOOK_RADIANS_PER_PIXEL,
      (now.y - last.y) * LOOK_RADIANS_PER_PIXEL,
    );
  }
  private steer(across: number, down: number) {
    const steering = steeringFrom(across, down);
    this.input.steer(steering);
    this.stick.classList.toggle("sprinting", steering.wantsSprint);
    const share = Math.min(1, KNOB_TRAVEL / Math.hypot(across, down));
    this.moveKnob(across * share, down * share);
  }
  private moveKnob(across: number, down: number) {
    const knob = this.stick.firstElementChild as HTMLElement;
    knob.style.translate = `${across}px ${down}px`;
  }
  private lift({ pointerId }: PointerEvent) {
    this.looking.delete(pointerId);
    if (this.walking?.pointerId === pointerId) this.stopWalking();
    if (this.attackPointer === pointerId) this.letGoAttack();
  }
  private letGoAttack() {
    this.attackPointer = null;
    this.attackButton.classList.remove("pressed");
    this.input.held = false;
  }
  private stopWalking() {
    this.walking = null;
    this.input.steer(STANDING);
    this.stick.classList.remove("active", "sprinting");
    this.stick.removeAttribute("style");
    this.moveKnob(0, 0);
  }
  /** Slots, items and recipes answer when the finger leaves them, like usual buttons. */
  private clickButton({ pointerType, target, clientX, clientY }: PointerEvent) {
    if (pointerType !== "touch") return;
    const pressed = (target as Element).closest<HTMLElement>(
      "button:not([data-command])",
    );
    if (pressed?.contains(document.elementFromPoint(clientX, clientY)))
      pressed.click();
  }
}
