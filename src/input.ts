import { clamp } from "./domain/math";
import type { Simulation } from "./domain/simulation";
import type { Slot, Vec2 } from "./domain/types";
import { isTestPage } from "./test-mode";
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
  slot: (slot: Slot) => void;
  jump: () => void;
  crouch: () => void;
  /** Picks the next thing in the bag or the next kit. */
  next: () => void;
  /** Goes through the finished kits, 1 forwards or -1 backwards. */
  turnKit: (step: number) => void;
  quality: () => void;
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
const CROUCH_KEYS = ["ControlLeft", "ControlRight"];
/** Letters that a person types into a field are no commands for the game. */
const isTyping = ({ target }: Event) =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
export class Input {
  private keys = new Set<string>();
  held = false;
  private canvas: HTMLCanvasElement | null = null;
  private hadLock = false;
  private readonly wheel = new WheelSteps();
  constructor(private handlers: InputHandlers) {
    window.addEventListener("keydown", (event) => {
      const sim = handlers.getSim();
      if (!sim || isTyping(event)) return;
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
      if (event.code === "KeyC")
        sim.state.player.thirdPerson = !sim.state.player.thirdPerson;
      if (/^Digit[1-4]$/.test(event.code))
        handlers.slot(Number(event.code.at(-1)) as Slot);
    });
    window.addEventListener("keyup", (event) => this.keys.delete(event.code));
    addEventListener("blur", () => {
      this.keys.clear();
      this.held = false;
    });
    document.addEventListener("mousemove", (event) => {
      const sim = handlers.getSim();
      if (
        !sim ||
        !handlers.playing() ||
        document.pointerLockElement !== this.canvas
      )
        return;
      this.wheel.trackMouse(event);
      sim.state.player.yaw -= event.movementX * 0.00235;
      sim.state.player.pitch = clamp(
        sim.state.player.pitch - event.movementY * 0.00235,
        -1.23,
        1.23,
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
      if (event.button !== 0 || !this.handlers.playing()) return;
      if (document.pointerLockElement !== canvas && !isTestPage) {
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
    if (isTestPage) return;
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
    this.keys.clear();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  /** Ctrl+W closes the tab, and no page can prevent it. */
  get mayCloseByAccident() {
    return CROUCH_KEYS.some((key) => this.keys.has(key));
  }
  get wantsSprint() {
    return this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
  }
  /** Unit vector of the pressed movement keys, or zero. */
  direction(yaw: number): Vec2 {
    const forward =
      Number(this.keys.has("KeyW") || this.keys.has("ArrowUp")) -
      Number(this.keys.has("KeyS") || this.keys.has("ArrowDown"));
    const right =
      Number(this.keys.has("KeyD") || this.keys.has("ArrowRight")) -
      Number(this.keys.has("KeyA") || this.keys.has("ArrowLeft"));
    const length = Math.max(1, Math.hypot(forward, right));
    return {
      x: (Math.sin(yaw) * forward - Math.cos(yaw) * right) / length,
      z: (Math.cos(yaw) * forward + Math.sin(yaw) * right) / length,
    };
  }
}
