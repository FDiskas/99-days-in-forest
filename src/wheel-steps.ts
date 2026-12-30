/** Events closer together than this belong to one movement of the finger. */
const GESTURE_GAP_MILLISECONDS = 100;
/** One notch of a usual wheel is 100 pixels. Touch surfaces send many small events. */
const STEP_PIXELS = 50;
/** Firefox can count lines or pages instead of pixels, see `WheelEvent.deltaMode`. */
const PIXELS_PER_UNIT = [1, 33, 400];
/** A hand that turns the view this fast can push the wheel by accident. */
const FLICK_PIXELS = 60;
const FLICK_MEMORY_MILLISECONDS = 100;
type WheelMove = Pick<
  WheelEvent,
  "deltaX" | "deltaY" | "deltaMode" | "timeStamp"
>;
type MouseMove = Pick<MouseEvent, "movementX" | "movementY" | "timeStamp">;
export type WheelStep = -1 | 0 | 1;
/** Turns raw wheel events into deliberate steps, one for each movement of the finger. */
export class WheelSteps {
  private travel = 0;
  private lastWheel = -Infinity;
  private isSpent = false;
  private flick = 0;
  private lastMouse = -Infinity;
  trackMouse({ movementX, movementY, timeStamp }: MouseMove) {
    this.flick = this.flickAt(timeStamp) + Math.hypot(movementX, movementY);
    this.lastMouse = timeStamp;
  }
  /** @returns 1 for a step down, -1 for a step up, 0 for no step. */
  take({ deltaX, deltaY, deltaMode, timeStamp }: WheelMove): WheelStep {
    if (timeStamp - this.lastWheel > GESTURE_GAP_MILLISECONDS) {
      this.travel = 0;
      this.isSpent = false;
    }
    this.lastWheel = timeStamp;
    if (this.flickAt(timeStamp) > FLICK_PIXELS) this.isSpent = true;
    if (this.isSpent || Math.abs(deltaX) > Math.abs(deltaY)) return 0;
    this.travel += deltaY * (PIXELS_PER_UNIT[deltaMode] ?? 1);
    if (Math.abs(this.travel) < STEP_PIXELS) return 0;
    this.isSpent = true;
    return this.travel > 0 ? 1 : -1;
  }
  private flickAt(timeStamp: number) {
    const age = timeStamp - this.lastMouse;
    return this.flick * Math.exp(-age / FLICK_MEMORY_MILLISECONDS);
  }
}
