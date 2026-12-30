import { describe, expect, test } from "bun:test";
import { WheelSteps } from "../../src/wheel-steps";
const NOTCH = 100;
const wheel = (timeStamp: number, deltaY: number, other = {}) => ({
  deltaX: 0,
  deltaY,
  deltaMode: 0,
  timeStamp,
  ...other,
});
const mouse = (timeStamp: number, movementX: number) => ({
  movementX,
  movementY: 0,
  timeStamp,
});
describe("wheel steps", () => {
  test("every slow notch is one step", () => {
    const steps = new WheelSteps();
    expect([0, 200, 400].map((at) => steps.take(wheel(at, NOTCH)))).toEqual([
      1, 1, 1,
    ]);
    expect(steps.take(wheel(600, -NOTCH))).toBe(-1);
  });
  test("a notch counted in lines is one step", () => {
    expect(new WheelSteps().take(wheel(0, 3, { deltaMode: 1 }))).toBe(1);
  });
  test("a long swipe on a touchpad is only one step", () => {
    const steps = new WheelSteps();
    const taken = Array.from({ length: 60 }, (_, i) =>
      steps.take(wheel(i * 16, 20)),
    );
    expect(taken.filter(Boolean)).toEqual([1]);
  });
  test("a finger that trembles on the wheel changes nothing", () => {
    const steps = new WheelSteps();
    const taken = [3, -2, 4, 1, -5].map((delta, i) =>
      steps.take(wheel(i * 16, delta)),
    );
    expect(taken.some(Boolean)).toBe(false);
  });
  test("sideways scrolling changes nothing", () => {
    const steps = new WheelSteps();
    expect(steps.take(wheel(0, 0, { deltaX: NOTCH }))).toBe(0);
    expect(steps.take(wheel(200, 60, { deltaX: NOTCH }))).toBe(0);
  });
  test("a fast turn of the view blocks the wheel for a moment", () => {
    const steps = new WheelSteps();
    for (let at = 0; at <= 100; at += 10) steps.trackMouse(mouse(at, 40));
    expect(steps.take(wheel(105, NOTCH))).toBe(0);
    expect(steps.take(wheel(600, NOTCH))).toBe(1);
  });
  test("a slow turn of the view does not block the wheel", () => {
    const steps = new WheelSteps();
    for (let at = 0; at <= 100; at += 10) steps.trackMouse(mouse(at, 2));
    expect(steps.take(wheel(105, NOTCH))).toBe(1);
  });
});
