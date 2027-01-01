import { expect, test, type Page } from "@playwright/test";
import { TABLE_LOGS } from "../../src/domain/constants";
import { createState } from "../../src/domain/rules";
import { TABLE } from "../../src/domain/structures";
import type { ResourceKind, State } from "../../src/domain/types";
import { placeBefore, SEED } from "./places";

async function open(page: Page, changes: Partial<State["player"]> = {}) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const state = createState(SEED);
  Object.assign(state, {
    elapsed: 40,
    nextHuntAt: 1e9,
    enemies: [],
    tableLogs: TABLE_LOGS,
  });
  Object.assign(state.player, changes);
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
const playerOf = (page: Page) =>
  page.evaluate(() => window.__forestTest.testState()!.player);

test("9, 0 and - make armor, a pouch and boots from pelts", async ({
  page,
}) => {
  const pelts = Array<ResourceKind>(11).fill("pelt");
  const errors = await open(page, { bag: 3, inventory: ["bone", ...pelts] });
  const { position, yaw } = placeBefore(TABLE);
  await page.evaluate(([at, turn]) => window.__forestTest.testPose(at, turn), [
    position,
    yaw,
  ] as const);
  await expect(page.locator("#target")).toHaveText("E · Gaminti");
  await page.keyboard.press("KeyE");
  await expect(page.locator("#crafting-stock")).toContainText("Kailis: 11");
  await expect(page.locator('[data-recipe="boots"]')).toBeEnabled();
  const [table, hotbar] = await Promise.all([
    page.locator("#crafting").boundingBox(),
    page.locator(".hotbar").boundingBox(),
  ]);
  expect(table!.y + table!.height).toBeLessThan(hotbar!.y);
  await page.screenshot({ path: "test-results/garments-table.png" });
  for (const key of ["Digit9", "Digit0", "Minus"])
    await page.keyboard.press(key);
  await expect
    .poll(() => playerOf(page))
    .toMatchObject({
      hasCoat: false,
      hasArmor: true,
      hasPouch: true,
      hasBoots: true,
      inventory: [],
    });
  await expect(page.locator("#bag-count")).toHaveText("0 / 18");
  await expect(page.locator('[data-garment="armor"]')).toBeVisible();
  await expect(page.locator('[data-garment="coat"]')).toBeHidden();
  await page.keyboard.press("KeyE");
  await page.screenshot({ path: "test-results/garments-worn.png" });
  expect(errors).toEqual([]);
});

test("M turns the sound off and on, and the pause shows every key", async ({
  page,
}) => {
  const errors = await open(page);
  const sound = page.locator("#audio-toggle");
  await expect(sound).toHaveText("Garsas · M");
  await page.keyboard.press("KeyM");
  await expect(sound).toHaveText("Garsas išjungtas · M");
  await page.keyboard.press("KeyM");
  await expect(sound).toHaveText("Garsas · M");

  await page.keyboard.press("Escape");
  const keys = page.locator("#pause-menu .controls");
  await expect(keys).toBeVisible();
  await expect(keys).toContainText("M Įjungti / išjungti garsą");
  expect(await keys.innerHTML()).toBe(
    await page.locator("#menu .controls").innerHTML(),
  );
  await expect(page.locator("#resume")).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#save-exit")).toBeInViewport({ ratio: 1 });
  await expect(keys).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("KeyM");
  await expect(sound).toHaveText("Garsas išjungtas · M");
  await page.screenshot({ path: "test-results/pause-keys.png" });
  await page.keyboard.press("KeyP");
  await expect(page.locator("#pause-menu")).toBeHidden();
  expect(errors).toEqual([]);
});
