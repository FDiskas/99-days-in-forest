import { clamp } from "./domain/math";
import type { Simulation } from "./domain/simulation";
import type { Vec2 } from "./domain/types";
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
  quality: () => void;
  select: (n: number) => void;
};
export class Input {
  private keys = new Set<string>();
  held = false;
  private canvas: HTMLCanvasElement | null = null;
  private hadLock = false;
  private readonly wheel = new WheelSteps();
  constructor(private handlers: InputHandlers) {
    window.addEventListener("keydown", (event) => {
      const sim = handlers.getSim();
      if (!sim) return;
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "Space",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
        ].includes(event.code)
      )
        event.preventDefault();
      this.keys.add(event.code);
      if (event.repeat) return;
      if (event.code === "KeyP" || event.code === "Escape") {
        if (handlers.playing()) handlers.pause();
        else if (event.code === "KeyP") handlers.resume();
        return;
      }
      if (!handlers.playing()) return;
      if (event.code === "KeyE") handlers.interact();
      if (event.code === "KeyQ") handlers.feed();
      if (event.code === "KeyF") handlers.plant();
      if (event.code === "KeyG") handlers.drop();
      if (event.code === "KeyK") handlers.quality();
      if (event.code === "KeyC")
        sim.state.player.thirdPerson = !sim.state.player.thirdPerson;
      if (["Digit1", "Digit2", "Digit3"].includes(event.code))
        sim.state.player.slot = Number(event.code.at(-1)) as 1 | 2 | 3;
      if (event.code === "KeyR" && sim.state.player.inventory.length)
        handlers.select(
          (sim.state.player.selected + 1) % sim.state.player.inventory.length,
        );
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
        else p.slot = (((p.slot + step + 2) % 3) + 1) as 1 | 2 | 3;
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
