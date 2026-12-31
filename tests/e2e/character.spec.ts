import { expect, test, type Page } from "@playwright/test";
import { CROUCH_SPEED } from "../../src/domain/constants";
import { towards } from "../../src/domain/math";
import { createState } from "../../src/domain/rules";
import { TOWER_HEIGHT } from "../../src/domain/structures";
import type { Player } from "../../src/domain/types";
import { freePlace, SEED } from "./places";
const EXPECTED_MESSAGES = /WebGPU is not available|GL Driver Message/;
const TOOL_KEYS = ["Digit1", "Digit2", "Digit3", "Digit4"];
const WALKS = {
  forward: ["KeyW"],
  run: ["KeyW", "ShiftLeft"],
  backwards: ["KeyS"],
  sideways: ["KeyA"],
};
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/character-${name}.png` });
const playerOf = (page: Page) =>
  page.evaluate(() => window.__forestTest.testState()!.player);
function thirdPersonState(changes: Partial<Player> = {}) {
  const state = createState(SEED);
  Object.assign(state, { elapsed: 90, nextHuntAt: 1e9, enemies: [] });
  Object.assign(state.player, { thirdPerson: true, spear: 1 }, changes);
  return state;
}
async function open(page: Page, state: ReturnType<typeof createState>) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    const text = message.text();
    if (/WebGL|shader|THREE/i.test(text) && !EXPECTED_MESSAGES.test(text))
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
test("the main character holds every tool, strikes and moves in all directions", async ({
  page,
}) => {
  const errors = await open(page, thirdPersonState());
  for (const key of TOOL_KEYS) {
    await page.keyboard.press(key);
    await page.waitForTimeout(250);
    await picture(page, `tool-${key.at(-1)}`);
  }
  for (const key of ["Digit1", "Digit2"]) {
    await page.keyboard.press(key);
    await page.mouse.move(400, 300);
    await page.mouse.down();
    await page.waitForTimeout(120);
    await picture(page, `blow-${key.at(-1)}`);
    await page.mouse.up();
  }
  for (const [name, keys] of Object.entries(WALKS)) {
    const { position: start } = await playerOf(page);
    for (const key of keys) await page.keyboard.down(key);
    await expect
      .poll(async () => {
        const { x, z } = (await playerOf(page)).position;
        return Math.hypot(x - start.x, z - start.z);
      })
      .toBeGreaterThan(0.8);
    await picture(page, name);
    for (const key of keys) await page.keyboard.up(key);
  }
  expect(errors).toEqual([]);
});
test("the main character climbs a ladder with the axe on the back", async ({
  page,
}) => {
  const { position, yaw } = freePlace("tower", 10, 1.8);
  const at = towards(position, yaw, 3);
  const state = thirdPersonState({
    position: towards(at, yaw, 2.6),
    yaw: yaw + Math.PI,
  });
  state.structures.push({ id: "B1", kind: "tower", position: at, yaw });
  const errors = await open(page, state);
  await page.keyboard.down("KeyW");
  const altitude = async () => (await playerOf(page)).altitude;
  await expect.poll(altitude, { timeout: 15000 }).toBeGreaterThan(1.2);
  await picture(page, "ladder");
  await expect
    .poll(altitude, { timeout: 15000 })
    .toBeGreaterThan(TOWER_HEIGHT - 0.4);
  await page.keyboard.up("KeyW");
  expect(errors).toEqual([]);
});
test("space jumps, and Ctrl crouches until it is pressed again", async ({
  page,
}) => {
  const errors = await open(page, thirdPersonState());
  const isCrouching = async () => (await playerOf(page)).isCrouching;
  /** Metres that W moves the player in one second of the game. */
  const walk = () =>
    page.evaluate(async () => {
      const game = window.__forestTest;
      const { position, elapsed } = snapshot();
      function snapshot() {
        const { player, elapsed } = game.testState()!;
        return { position: { ...player.position }, elapsed };
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const now = snapshot();
      const metres = Math.hypot(
        now.position.x - position.x,
        now.position.z - position.z,
      );
      return metres / (now.elapsed - elapsed);
    });
  await page.keyboard.press("Space");
  await expect
    .poll(async () => (await playerOf(page)).altitude, { intervals: [30] })
    .toBeGreaterThan(0.4);
  await picture(page, "jump");
  await expect.poll(async () => (await playerOf(page)).altitude).toBe(0);
  await page.keyboard.press("Control");
  await expect.poll(isCrouching).toBe(true);
  await expect(page.locator("#crouching")).toBeVisible();
  await page.waitForTimeout(500);
  await picture(page, "crouch");
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(200);
  expect(await walk()).toBeLessThan(CROUCH_SPEED * 1.15);
  await page.keyboard.up("KeyW");
  await page.keyboard.press("Control");
  await expect.poll(isCrouching).toBe(false);
  await expect(page.locator("#crouching")).toBeHidden();
  expect(errors).toEqual([]);
});
test("the browser asks before Ctrl+W closes a running game", async ({
  page,
}) => {
  await open(page, thirdPersonState());
  await page.mouse.click(400, 300);
  await page.keyboard.down("Control");
  const question = page.waitForEvent("dialog", { timeout: 10000 });
  await page.close({ runBeforeUnload: true });
  const dialog = await question;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await expect(page.locator("#hud")).toBeVisible();
});
