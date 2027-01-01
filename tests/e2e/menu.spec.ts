import { expect, test, type Page } from "@playwright/test";
const LETTERS = "qwertyuiopasdfghjklzxcvbnm";
async function openMenu(page: Page) {
  await page.goto("/?test=1");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 60000 });
}
const lookInGame = (page: Page) =>
  page.evaluate(() => window.__forestTest.testState()!.player.look);
test("the fields of the menu accept every letter, digit and space", async ({
  page,
}) => {
  await openMenu(page);
  const name = page.locator("#player-name");
  const code = page.locator("#room-code-input");
  for (const part of LETTERS.match(/.{1,13}/g)!) {
    await name.fill("");
    await name.pressSequentially(part);
    await expect(name).toHaveValue(part);
  }
  await name.fill("");
  await name.pressSequentially("Ona 12 Wasd");
  await expect(name).toHaveValue("Ona 12 Wasd");
  await code.pressSequentially("wasdkp");
  expect((await code.inputValue()).toUpperCase()).toBe("WASDKP");
  await expect(page.locator("#menu")).toBeVisible();
});
test("the chosen character plays and is remembered", async ({ page }) => {
  await openMenu(page);
  await expect(page.getByLabel("Vyras")).toBeChecked();
  await page.locator(".look", { hasText: "Moteris" }).click();
  await page.screenshot({ path: "test-results/menu-looks.png" });
  await page.locator("#new-game").click();
  await expect(page.locator("#hud")).toBeVisible({ timeout: 30000 });
  expect(await lookInGame(page)).toBe("woman");
  await page.goto("/?test=1");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 60000 });
  await expect(page.getByLabel("Moteris")).toBeChecked();
});

test("the chosen difficulty rules the new forest and is remembered", async ({
  page,
}) => {
  await openMenu(page);
  await expect(page.getByLabel("Vidutinis")).toBeChecked();
  await expect(page.locator("#continue-game")).toHaveText("Tęsti žaidimą");
  await page.locator(".difficulty", { hasText: "Lengvas" }).click();
  await expect(page.locator("#difficulty-note")).toContainText("nepavargsti");
  await page.screenshot({ path: "test-results/menu-difficulty.png" });

  await page.locator("#new-game").click();
  await expect(page.locator("#hud")).toBeVisible({ timeout: 30000 });
  const difficulty = () =>
    page.evaluate(() => window.__forestTest.testState()!.difficulty);
  expect(await difficulty()).toBe("easy");
  await expect(page.locator("#health-bar")).toBeVisible();
  await expect(page.locator("#stamina")).toBeHidden();
  await page.screenshot({ path: "test-results/hud-easy.png" });

  await page.goto("/?test=1");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 60000 });
  await expect(page.getByLabel("Lengvas")).toBeChecked();
  await expect(page.locator("#continue-game")).toContainText(
    "1 diena · Lengvas",
  );
  await page.locator(".difficulty", { hasText: "Sunkus" }).click();
  await page.locator("#continue-game").click();
  await expect(page.locator("#hud")).toBeVisible({ timeout: 30000 });
  expect(await difficulty()).toBe("easy");
});
