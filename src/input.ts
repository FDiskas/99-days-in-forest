import { NUMBER_KEYS } from "./control-names";
import { clamp } from "./domain/math";
import type { Simulation } from "./domain/simulation";
import type { Gesture, Slot, Vec2 } from "./domain/types";
import { isTestPage } from "./test-mode";
import { STANDING, type Steering } from "./touch/stick";
import type { TouchMode } from "./touch/touch-mode";
import { WheelSteps } from "./wheel-steps";
export type InputHandlers = {
  getSim: () => Simulation | null;
  playing: () => boolean;
  pause: () => void;
  resume: () => void;
  attack: () => void;
  interact: () => void;
  feed: () => void;
  plant: () => void;
  drop: () => void;
  dismantle: () => void;
  throwJavelin: () => void;
  gesture: (gesture: Gesture) => void;
  /** Opens the line for a message to friends. */
  chat: () => void;
  /** The number row chooses a tool, or a recipe while the table is open. 1 is the first key. */
  numberKey: (place: number) => void;
  jump: () => void;
  crouch: () => void;
  /** Picks the next thing in the bag or the next kit. */
  next: () => void;
  /** Goes through the finished kits, 1 forwards or -1 backwards. */
  turnKit: (step: number) => void;
  quality: () => void;
  camera: () => void;
  /** Turns the sound on or off, also while the pause menu is open. */
  mute: () => void;
  select: (n: number) => void;
};
const MOVEMENT_KEYS = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);
const MOUSE_RADIANS_PER_PIXEL = 0.00235;
/** The player cannot look further up or down. */
const STEEPEST_LOOK = 1.23;
const CROUCH_KEYS = ["ControlLeft", "ControlRight"];
/** Letters that a person types into a field are no commands for the game. */
const isTyping = ({ target }: Event) =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
export class Input {
  private keys = new Set<string>();
  held = false;
  private steering = STANDING;
  private canvas: HTMLCanvasElement | null = null;
  private hadLock = false;
  private readonly wheel = new WheelSteps();
  constructor(
    private handlers: InputHandlers,
    private touchMode: TouchMode,
  ) {
    window.addEventListener("keydown", (event) => {
      if (!handlers.getSim() || isTyping(event)) return;
      // Ctrl is a key of the game, so its shortcuts must not open anything.
      const isBrowserKey = MOVEMENT_KEYS.has(event.code) || event.ctrlKey;
      if (handlers.playing() && isBrowserKey) event.preventDefault();
      this.keys.add(event.code);
      if (event.repeat) return;
      if (event.code === "KeyP" || event.code === "Escape") {
        if (handlers.playing()) handlers.pause();
        else if (event.code === "KeyP") handlers.resume();
        return;
      }
      if (event.code === "KeyM") handlers.mute();
      if (!handlers.playing()) return;
      if (event.code === "Space") handlers.jump();
      if (CROUCH_KEYS.includes(event.code)) handlers.crouch();
      if (event.code === "KeyE") handlers.interact();
      if (event.code === "KeyQ") handlers.feed();
      if (event.code === "KeyF") handlers.plant();
      if (event.code === "KeyG") handlers.drop();
      if (event.code === "KeyX") handlers.dismantle();
      if (event.code === "KeyR") handlers.next();
      if (event.code === "KeyK") handlers.quality();
      if (event.code === "KeyC") handlers.camera();
      if (event.code === "KeyT") handlers.throwJavelin();
      if (event.code === "KeyV") handlers.gesture("wave");
      if (event.code === "KeyB") handlers.gesture("point");
      if (event.code === "Enter") {
        // The same key press must not send the empty line at once.
        event.preventDefault();
        handlers.chat();
      }
      const place =
        NUMBER_KEYS.findIndex(({ code }) => code === event.code) + 1;
      if (place) handlers.numberKey(place);
    });
    window.addEventListener("keyup", (event) => this.keys.delete(event.code));
    addEventListener("blur", () => {
      this.keys.clear();
      this.held = false;
    });
    document.addEventListener("mousemove", (event) => {
      if (document.pointerLockElement !== this.canvas) return;
      this.wheel.trackMouse(event);
      this.turn(
        event.movementX * MOUSE_RADIANS_PER_PIXEL,
        event.movementY * MOUSE_RADIANS_PER_PIXEL,
      );
    });
    document.addEventListener("pointerlockchange", () => {
      const locked = document.pointerLockElement === this.canvas;
      if (!locked && this.hadLock && handlers.playing()) {
        this.held = false;
        handlers.pause();
      }
      this.hadLock = locked;
    });
    document.addEventListener("mouseup", () => {
      this.held = false;
    });
  }
  bind(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.addEventListener("mousedown", (event) => {
      if (!this.handlers.playing() || this.touchMode.isActive) return;
      const isLocked = document.pointerLockElement === canvas || isTestPage;
      if (event.button === 2 && isLocked) this.handlers.throwJavelin();
      if (event.button !== 0) return;
      if (!isLocked) {
        this.lock();
        return;
      }
      this.held = true;
      this.handlers.attack();
    });
    canvas.addEventListener(
      "wheel",
      (event) => {
        if (!this.handlers.playing()) return;
        event.preventDefault();
        const sim = this.handlers.getSim();
        const step = this.wheel.take(event);
        if (!sim || !step) return;
        const p = sim.state.player;
        if (p.slot === 3 && p.inventory.length)
          this.handlers.select(
            (p.selected + step + p.inventory.length) % p.inventory.length,
          );
        else {
          const kinds = Object.values(p.kits).filter((count) => count > 0);
          if (p.slot === 4 && kinds.length > 1) {
            this.handlers.turnKit(step);
            return;
          }
          const slots = kinds.length ? 4 : 3;
          p.slot = (((p.slot - 1 + step + slots) % slots) + 1) as Slot;
        }
      },
      { passive: false },
    );
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  }
  lock() {
    if (isTestPage || this.touchMode.isActive) return;
    try {
      const result = this.canvas?.requestPointerLock();
      if (result && typeof result.catch === "function")
        void result.catch(() => {});
    } catch {
      /* pointer lock may require a new click */
    }
  }
  unlock() {
    this.held = false;
    this.steering = STANDING;
    this.keys.clear();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  /** Walks like this until the next call. */
  steer(steering: Steering) {
    this.steering = steering;
  }
  /** Turns the view by these radians to the right and down. */
  turn(right: number, down: number) {
    const sim = this.handlers.getSim();
    if (!sim || !this.handlers.playing()) return;
    const { player } = sim.state;
    player.yaw -= right;
    player.pitch = clamp(player.pitch - down, -STEEPEST_LOOK, STEEPEST_LOOK);
  }
  /** Ctrl+W closes the tab, and no page can prevent it. */
  get mayCloseByAccident() {
    return CROUCH_KEYS.some((key) => this.keys.has(key));
  }
  get wantsSprint() {
    return (
      this.steering.wantsSprint ||
      this.keys.has("ShiftLeft") ||
      this.keys.has("ShiftRight")
    );
  }
  /** Where the keys and the stick lead. A half pushed stick gives a shorter vector. */
  direction(yaw: number): Vec2 {
    const forward =
      this.steering.forward +
      Number(this.keys.has("KeyW") || this.keys.has("ArrowUp")) -
      Number(this.keys.has("KeyS") || this.keys.has("ArrowDown"));
    const right =
      this.steering.right +
      Number(this.keys.has("KeyD") || this.keys.has("ArrowRight")) -
      Number(this.keys.has("KeyA") || this.keys.has("ArrowLeft"));
    const length = Math.max(1, Math.hypot(forward, right));
    return {
      x: (Math.sin(yaw) * forward - Math.cos(yaw) * right) / length,
      z: (Math.cos(yaw) * forward + Math.sin(yaw) * right) / length,
    };
  }
}
