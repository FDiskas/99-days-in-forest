import { expect, test, type Page } from "@playwright/test";
import { DAY_SECONDS, DAYLIGHT_SECONDS } from "../../src/domain/constants";
import { spawnEnemy } from "../../src/domain/enemies";
import { polar, radius } from "../../src/domain/math";
import { createState, fireRadius } from "../../src/domain/rules";
import type { State, Structure } from "../../src/domain/types";
import { stormOfDay } from "../../src/domain/weather";
import { SEED } from "./places";
const EXPECTED_MESSAGES = /WebGPU is not available|GL Driver Message/;
const GATE_DISTANCE = 9;
function campState(changes: Partial<State> = {}) {
  const state = createState(SEED);
  Object.assign(state, { elapsed: 40, nextHuntAt: 1e9, enemies: [] }, changes);
  return state;
}
async function open(page: Page, state: State) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    const text = message.text();
    if (
      /WebGL|WebGPU|shader|THREE/i.test(text) &&
      !EXPECTED_MESSAGES.test(text)
    )
      errors.push(text);
  });
  await page.addInitScript(
    (save) => localStorage.setItem("forest99:save:v1", JSON.stringify(save)),
    state,
  );
  await page.goto("/?test=1");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 60000 });
  await page.locator("#continue-game").click();
  await expect(page.locator("#hud")).toBeVisible({ timeout: 30000 });
  return errors;
}
const stateOf = (page: Page) =>
  page.evaluate(() => window.__forestTest.testState()!);
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/${name}.png` });
/** A closed ring of fences around the camp. The segment in the north is a gate. */
function ring(): Structure[] {
  const count = Math.round(Math.PI / Math.atan(1.5 / GATE_DISTANCE));
  return Array.from({ length: count }, (_, i) => {
    const angle = (i * Math.PI * 2) / count;
    return {
      id: "B" + (i + 1),
      kind: i ? "fence" : "gate",
      position: polar(1.5 / Math.tan(Math.PI / count), angle),
      yaw: angle,
    };
  });
}
test("the edge of the firelight is a ring of embers", async ({ page }) => {
  test.setTimeout(120000);
  const state = campState({ fuel: 240 });
  const edge = fireRadius(240);
  state.player.position = { x: 0, z: edge + 4 };
  Object.assign(state.player, { yaw: Math.PI, pitch: -0.35 });
  const errors = await open(page, state);
  await page.waitForTimeout(500);
  await picture(page, "ring-day");
  await page.evaluate(
    (elapsed) => (window.__forestTest.testSim()!.state.elapsed = elapsed),
    DAYLIGHT_SECONDS + 40,
  );
  await page.waitForTimeout(500);
  await picture(page, "ring-night");
  expect(errors).toEqual([]);
});
test("a gate opens for the walking player and closes behind", async ({
  page,
}) => {
  test.setTimeout(120000);
  const state = campState({ fuel: 200, structures: ring(), nextId: 90 });
  state.player.position = { x: 0, z: 5 };
  Object.assign(state.player, { yaw: 0, pitch: -0.05 });
  const errors = await open(page, state);
  const distanceToFire = async () =>
    radius((await stateOf(page)).player.position);
  await page.waitForTimeout(500);
  await picture(page, "gate-closed");
  await page.keyboard.down("KeyW");
  await expect.poll(distanceToFire).toBeGreaterThan(7.6);
  await picture(page, "gate-open");
  await expect.poll(distanceToFire, { timeout: 15000 }).toBeGreaterThan(14);
  await page.keyboard.up("KeyW");
  await page.evaluate(() => {
    const { player } = window.__forestTest.testSim()!.state;
    player.yaw = Math.PI;
  });
  await page.waitForTimeout(700);
  await picture(page, "gate-closed-outside");
  // Beside the gate the fence still stops the player.
  await page.evaluate(() =>
    window.__forestTest.testPose({ x: 13, z: 0 }, -Math.PI / 2),
  );
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(2500);
  await page.keyboard.up("KeyW");
  expect(await distanceToFire()).toBeGreaterThan(8);
  expect(errors).toEqual([]);
});
test("a storm brings rain, a weaker fire and cold", async ({ page }) => {
  test.setTimeout(120000);
  const day = Array.from({ length: 200 }, (_, i) => i + 1).find(
    (each) => (stormOfDay(SEED, each)?.end ?? Infinity) < DAYLIGHT_SECONDS,
  )!;
  const storm = stormOfDay(SEED, day)!;
  const state = campState({
    elapsed: (day - 1) * DAY_SECONDS + storm.start - 2,
    fuel: 200,
    warnDay: day,
    leftoverDay: day,
  });
  state.player.position = { x: 0, z: 9 };
  Object.assign(state.player, { yaw: Math.PI, pitch: 0.05 });
  const errors = await open(page, state);
  await picture(page, "storm-before");
  await expect(page.locator("#phase")).toHaveText("Diena · Audra", {
    timeout: 20000,
  });
  await page.evaluate(
    () => (window.__forestTest.testSim()!.state.elapsed += 12),
  );
  const before = await stateOf(page);
  await page.waitForTimeout(4000);
  const after = await stateOf(page);
  const burnt = (before.fuel - after.fuel) / (after.elapsed - before.elapsed);
  expect(burnt).toBeCloseTo(3, 1);
  expect(after.player.hp).toBe(100);
  await picture(page, "storm-fire");
  await page.evaluate(() => (window.__forestTest.testSim()!.state.fuel = 0.1));
  await expect(page.locator("#safe-status")).toContainText("ŠALTA");
  await page.waitForTimeout(3500);
  expect((await stateOf(page)).player.hp).toBeLessThan(99.5);
  await picture(page, "storm-cold");
  expect(errors).toEqual([]);
});
test("the night freezes people outside the ring of a burning fire", async ({
  page,
}) => {
  test.setTimeout(120000);
  const state = campState({ elapsed: DAYLIGHT_SECONDS + 20, fuel: 200 });
  const edge = fireRadius(state.fuel);
  state.player.position = { x: 0, z: edge - 3 };
  const errors = await open(page, state);
  await expect(page.locator("#safe-status")).toContainText("SAUGU");
  await page.waitForTimeout(2500);
  expect((await stateOf(page)).player.hp).toBe(100);
  await page.evaluate(
    (z) => window.__forestTest.testPose({ x: 0, z }, Math.PI),
    edge + 4,
  );
  await expect(page.locator("#safe-status")).toContainText("ŠALTA");
  await page.waitForTimeout(2500);
  const frozen = (await stateOf(page)).player.hp;
  expect(frozen).toBeLessThan(99.5);
  await page.evaluate(
    (z) => window.__forestTest.testPose({ x: 0, z }, Math.PI),
    edge - 3,
  );
  await expect(page.locator("#safe-status")).toContainText("SAUGU");
  await expect
    .poll(async () => (await stateOf(page)).player.hp)
    .toBeGreaterThan(frozen);
  expect(errors).toEqual([]);
});
test("every graphics quality and the miniature of the pause draw without errors", async ({
  page,
}) => {
  test.setTimeout(120000);
  const state = campState({ elapsed: DAYLIGHT_SECONDS + 20, fuel: 200 });
  const torch = { kind: "torch" as const, yaw: 0 };
  state.structures = [
    ...ring(),
    { ...torch, id: "B90", position: { x: 4, z: 6 } },
    { ...torch, id: "B91", position: { x: -5, z: 4 } },
  ];
  state.player.position = { x: 3, z: -5 };
  const errors = await open(page, state);
  const names = new Set<string>();
  for (let step = 0; step < 4; step++) {
    names.add(await page.locator("#quality").innerText());
    await page.waitForTimeout(700);
    await page.keyboard.press("KeyP");
    await expect(page.locator("#pause-menu")).toBeVisible();
    await page.waitForTimeout(300);
    await picture(page, `pause-${step}`);
    await page.locator("#resume").click();
    await page.keyboard.press("KeyK");
  }
  expect(names.size).toBe(3);
  expect(errors).toEqual([]);
});
test("a drawn wolf runs with its head first", async ({ page }) => {
  test.setTimeout(120000);
  const state = campState({ elapsed: 60 });
  Object.assign(state.player, { position: { x: 25, z: 20 }, yaw: 1, hp: 100 });
  spawnEnemy(state, {
    kind: "wolf",
    level: 1,
    position: { x: 25 + Math.sin(1) * 9, z: 20 + Math.cos(1) * 9 },
    mode: "attack",
  });
  const errors = await open(page, state);
  const crab = await page.evaluate(async () => {
    const { state } = window.__forestTest.testSim()!;
    const samples: number[] = [];
    const end = performance.now() + 9000;
    while (performance.now() < end) {
      await new Promise(requestAnimationFrame);
      state.player.hp = 100;
      const motion = window.__forestTest.testAnimalMotion();
      if (motion && motion.speed > 1) samples.push(Math.abs(motion.sideways));
    }
    return samples;
  });
  await picture(page, "wolf-circle");
  const share =
    crab.filter((angle) => angle > Math.PI / 4).length / crab.length;
  console.log(`samples ${crab.length}, sideways ${(share * 100).toFixed(1)} %`);
  expect(crab.length).toBeGreaterThan(50);
  expect(share).toBeLessThan(0.08);
  expect(errors).toEqual([]);
});
test("a wolf runs around the firelight to a player on the other side", async ({
  page,
}) => {
  test.setTimeout(120000);
  const state = campState({ elapsed: 60, fuel: 200 });
  Object.assign(state.player, { position: polar(26, 1), yaw: 1 + Math.PI });
  spawnEnemy(state, {
    kind: "wolf",
    level: 1,
    position: polar(40, 1 + Math.PI),
    mode: "track",
  });
  const errors = await open(page, state);
  const hunt = await page.evaluate(async () => {
    const sim = window.__forestTest.testSim()!;
    const { player, enemies } = sim.state;
    const wolf = enemies[0]!;
    const gapToPlayer = () =>
      Math.hypot(
        wolf.position.x - player.position.x,
        wolf.position.z - player.position.z,
      );
    let gapToLight = Infinity;
    const end = performance.now() + 60000;
    while (performance.now() < end && gapToPlayer() > 3) {
      await new Promise(requestAnimationFrame);
      player.hp = 100;
      const { x, z } = wolf.position;
      gapToLight = Math.min(gapToLight, Math.hypot(x, z) - sim.radius);
    }
    return { gapToLight, gapToPlayer: gapToPlayer() };
  });
  await picture(page, "wolf-around-fire");
  console.log("hunt", JSON.stringify(hunt));
  expect(hunt.gapToPlayer).toBeLessThanOrEqual(3);
  expect(hunt.gapToLight).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
