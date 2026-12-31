import { describe, expect, test } from "bun:test";
import {
  FALL_SECONDS,
  GONE_SECONDS,
  leanAfter,
  sinkAfter,
} from "../../src/render/tree-fall";
const LYING = Math.PI / 2;
const times = (from: number, to: number) =>
  Array.from({ length: 60 }, (_, i) => from + ((to - from) * i) / 59);
describe("a falling tree", () => {
  test("stands at the last blow and lies at the end of the fall", () => {
    expect(leanAfter(0, LYING)).toBe(0);
    expect(leanAfter(FALL_SECONDS, LYING)).toBeCloseTo(LYING, 5);
  });
  test("never swings back before it hits the ground", () => {
    const leans = times(0, FALL_SECONDS).map((t) => leanAfter(t, LYING));
    leans
      .slice(1)
      .forEach((lean, i) => expect(lean).toBeGreaterThanOrEqual(leans[i]!));
  });
  test("bounces only a little and comes to rest", () => {
    const leans = times(FALL_SECONDS, GONE_SECONDS).map((t) =>
      leanAfter(t, LYING),
    );
    expect(Math.min(...leans)).toBeGreaterThan(LYING - 0.05);
    expect(leans.at(-1)).toBeCloseTo(LYING, 2);
  });
  test("sinks into the ground only after it has lain there", () => {
    expect(sinkAfter(FALL_SECONDS)).toBe(0);
    expect(sinkAfter(GONE_SECONDS)).toBeCloseTo(1, 5);
  });
});
