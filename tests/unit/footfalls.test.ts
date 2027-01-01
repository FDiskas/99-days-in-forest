import { expect, test } from "bun:test";
import { Footfalls } from "../../src/audio/footfalls";
import { createEnemy } from "../../src/domain/enemies";
const TICK = 1 / 60;
const wolf = () =>
  createEnemy(
    { kind: "wolf", level: 1, position: { x: 0, z: 0 }, mode: "attack" },
    { id: "E1", day: 1 },
  );
/** Counts the steps of one second while the wolf is at `place(time)`. */
function stepsOf(place: (time: number) => number) {
  const footfalls = new Footfalls();
  const enemy = wolf();
  let steps = 0;
  for (let time = 0; time <= 1; time += TICK) {
    enemy.position = { x: place(time), z: 0 };
    steps += footfalls.listen([enemy]).length;
  }
  return steps;
}
test("an enemy that stands makes no steps", () => {
  expect(stepsOf(() => 5)).toBe(0);
});
test("an enemy that others push to and fro makes no steps", () => {
  expect(stepsOf((time) => 0.5 * Math.sin(time * 40))).toBe(0);
});
test("a faster enemy steps more often", () => {
  const slow = stepsOf((time) => time * 4);
  expect(slow).toBeGreaterThan(0);
  expect(stepsOf((time) => time * 8)).toBeGreaterThan(slow);
});
test("a jump of the rules is not a step", () => {
  expect(stepsOf((time) => (time < 0.5 ? 0 : 50))).toBe(0);
});
