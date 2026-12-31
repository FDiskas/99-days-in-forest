import { describe, expect, test } from "bun:test";
import { RUN_SPEED } from "../../src/domain/constants";
import { SmoothFollow } from "../../src/render/smooth-follow";
const FRAME = 1 / 60;
const MESSAGES_PER_SECOND = 20;
/** Speeds, frame by frame, behind a runner whose position arrives in jumps. */
function speedsBehindRunner(seconds: number) {
  const follow = new SmoothFollow({ x: 0, z: 0 });
  return Array.from({ length: Math.round(seconds / FRAME) }, (_, frame) => {
    const message = Math.floor(frame * FRAME * MESSAGES_PER_SECOND);
    const before = follow.position.z;
    follow.update(
      { x: 0, z: (message / MESSAGES_PER_SECOND) * RUN_SPEED },
      FRAME,
    );
    return (follow.position.z - before) / FRAME;
  });
}
describe("smooth follow", () => {
  test("keeps an even speed between network messages", () => {
    const steady = speedsBehindRunner(3).slice(60);
    expect(Math.min(...steady)).toBeGreaterThan(RUN_SPEED * 0.85);
    expect(Math.max(...steady)).toBeLessThan(RUN_SPEED * 1.15);
  });
  test("arrives and stops without passing the goal", () => {
    const follow = new SmoothFollow({ x: 0, z: 0 });
    for (let i = 0; i < 120; i++) {
      follow.update({ x: 3, z: 0 }, FRAME);
      expect(follow.position.x).toBeLessThanOrEqual(3);
    }
    expect(follow.position.x).toBeCloseTo(3, 3);
    expect(follow.velocity.x).toBeCloseTo(0, 2);
  });
  test("jumps at once when the rules moved the goal", () => {
    const follow = new SmoothFollow({ x: 0, z: 0 });
    follow.update({ x: 50, z: 0 }, FRAME);
    expect(follow.position).toEqual({ x: 50, z: 0 });
    expect(follow.velocity).toEqual({ x: 0, z: 0 });
  });
});
