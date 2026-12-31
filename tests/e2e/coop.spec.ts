import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { TABLE_LOGS } from "../../src/domain/constants";
import { createState } from "../../src/domain/rules";
import {
  FENCE_HEIGHT,
  GRINDER,
  TABLE,
  type Place,
} from "../../src/domain/structures";
import type { Player, State } from "../../src/domain/types";
import { freePlace, placeBefore, SEED } from "./places";
const TAB_NETWORK_PAGE = "/?test=1&net=tabs";
/** Daylight, a burning fire and no hunts, so that only the players act. */
function quietCamp() {
  const state = createState(SEED);
  Object.assign(state, { elapsed: 30, fuel: 900, nextHuntAt: 1e6 });
  state.enemies = [];
  return state;
}
async function openMenu(context: BrowserContext, errors: string[]) {
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(TAB_NETWORK_PAGE);
  await expect(page.locator("#loading")).toBeHidden({ timeout: 60000 });
  return page;
}
async function hostGame(context: BrowserContext, errors: string[]) {
  await context.addInitScript((save: State) => {
    if (!sessionStorage.getItem("prepared"))
      localStorage.setItem("forest99:save:v1", JSON.stringify(save));
    sessionStorage.setItem("prepared", "1");
  }, quietCamp());
  const host = await openMenu(context, errors);
  await host.locator("#player-name").fill("Jonas");
  await host.locator("#continue-game").click();
  await expect(host.locator("#hud")).toBeVisible({ timeout: 30000 });
  await host.keyboard.press("KeyP");
  await host.locator("#invite").click();
  await expect(host.locator("#room-code")).toHaveText(/^[A-Z0-9]{6}$/);
  const code = await host.locator("#room-code").innerText();
  await host.locator("#resume").click();
  return { host, code };
}
async function joinGame(guest: Page, { name, code }: Record<string, string>) {
  await guest.locator("#player-name").fill(name!);
  const field = guest.locator("#room-code-input");
  await field.clear();
  await field.pressSequentially(code!.toLowerCase());
  await guest.locator("#join-room").click();
}
const stateOf = (page: Page) =>
  page.evaluate(() => window.__forestTest.testState()!);
const standAt = (page: Page, place: Place) =>
  page.evaluate(
    ({ position, yaw }) => window.__forestTest.testPose(position, yaw),
    place,
  );
/** The body of the only guest, as the host knows it. */
const guestOnHost = async (host: Page) => (await stateOf(host)).companions[0]!;
const changeGuest = (host: Page, change: Partial<Player>) =>
  host.evaluate(
    (fields) =>
      void Object.assign(
        window.__forestTest.testSim()!.state.companions[0]!,
        fields,
      ),
    change,
  );
test("two players share one forest, help each other and lose together", async ({
  context,
}) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  const { host, code } = await hostGame(context, errors);
  const guest = await openMenu(context, errors);
  await guest.locator(".look", { hasText: "Moteris" }).click();
  await joinGame(guest, { name: "Ona", code });
  await expect(guest.locator("#hud")).toBeVisible({ timeout: 60000 });
  await expect(guest.locator("#team")).toContainText("Jonas");
  await expect(host.locator("#team")).toContainText("Ona");
  expect((await stateOf(guest)).seed).toBe((await stateOf(host)).seed);
  expect((await guestOnHost(host)).look).toBe("woman");
  expect((await stateOf(guest)).companions[0]!.look).toBe("man");

  await test.step("the guest walks and the host sees it", async () => {
    const before = (await guestOnHost(host)).position;
    await guest.keyboard.down("KeyW");
    await expect
      .poll(
        async () => {
          const { position } = await guestOnHost(host);
          return Math.hypot(position.x - before.x, position.z - before.z);
        },
        { timeout: 15000 },
      )
      .toBeGreaterThan(1);
    await guest.keyboard.up("KeyW");
  });

  await test.step("friends write, wave and point", async () => {
    await standAt(host, { position: { x: 0, z: 8 }, yaw: Math.PI });
    await standAt(guest, { position: { x: 1.2, z: 4 }, yaw: 0 });
    await guest.keyboard.press("Enter");
    await expect(guest.locator("#chat-text")).toBeFocused();
    await guest.keyboard.type("Eime prie dūmų {W}!");
    await guest.keyboard.press("Enter");
    await expect(guest.locator("#chat")).toBeHidden();
    await expect(host.locator("#messages .chat")).toHaveText(
      "Ona: Eime prie dūmų W!",
    );
    await expect(guest.locator("#messages .chat")).toContainText("Ona:");
    await guest.keyboard.press("KeyV");
    await expect(host.locator("#messages")).toContainText("Ona moja ranka.");
    await host.bringToFront();
    await host.waitForTimeout(500);
    await host.screenshot({ path: "test-results/coop-wave-and-words.png" });
    const [goal, friends] = await Promise.all(
      ["#goal", ".team"].map((part) => host.locator(part).boundingBox()),
    );
    expect(goal!.x + goal!.width, "the panels stand apart").toBeLessThan(
      friends!.x,
    );
    await host.keyboard.press("KeyB");
    await expect(guest.locator("#messages")).toContainText("Jonas rodo kryptį");
  });

  await test.step("the guest takes a log and feeds the shared fire", async () => {
    await host.evaluate(() =>
      window.__forestTest.testSim()!.state.drops.push({
        id: "D900",
        kind: "log",
        position: { x: 20, z: 0 },
      }),
    );
    await guest.evaluate(() =>
      window.__forestTest.testPose({ x: 20, z: 1.5 }, Math.PI),
    );
    await expect(guest.locator("#target")).toContainText("Malka");
    await guest.keyboard.press("KeyE");
    await expect(guest.locator("#bag-count")).toHaveText("1 / 5");
    expect((await stateOf(host)).player.inventory).toEqual([]);
    const { fuel } = await stateOf(host);
    await guest.evaluate(() =>
      window.__forestTest.testPose({ x: 0, z: 3 }, Math.PI),
    );
    await guest.keyboard.press("KeyQ");
    await expect(guest.locator("#bag-count")).toHaveText("0 / 5");
    expect((await stateOf(host)).fuel).toBeGreaterThan(fuel);
  });

  await test.step("the guest saws, crafts and builds, the host takes it back", async () => {
    await host.evaluate((tableLogs) => {
      window.__forestTest.testSim()!.state.tableLogs = tableLogs;
    }, TABLE_LOGS);
    await changeGuest(host, { inventory: ["log", "coal"] });
    await standAt(guest, placeBefore(GRINDER));
    await expect(guest.locator("#target")).toContainText("lentpjūvę");
    await guest.keyboard.press("KeyE");
    await expect(guest.locator("#plank-count")).toHaveText("2");
    await expect(host.locator("#plank-count")).toHaveText("2");
    await standAt(guest, placeBefore(TABLE));
    await expect(guest.locator("#target")).toHaveText("E · Gaminti");
    await guest.keyboard.press("KeyE");
    await expect(guest.locator('[data-recipe="torch"]')).toBeEnabled();
    await guest.keyboard.press("Digit2");
    await expect(host.locator("#plank-count")).toHaveText("0");
    await guest.keyboard.press("KeyE");
    await guest.keyboard.press("Digit4");
    const place = freePlace("torch", 9);
    await standAt(guest, place);
    await expect(guest.locator("#target")).toContainText("Pastatyti");
    await guest.mouse.move(400, 300);
    await guest.mouse.down();
    await guest.mouse.up();
    await expect
      .poll(async () => (await stateOf(host)).structures.length)
      .toBe(1);
    await standAt(guest, { position: { x: 0, z: 3 }, yaw: Math.PI });
    await standAt(host, place);
    await expect(host.locator("#target")).toContainText("X · Išardyti");
    await host.screenshot({ path: "test-results/coop-torch.png" });
    await host.keyboard.press("KeyX");
    await expect
      .poll(async () => (await stateOf(guest)).structures.length)
      .toBe(0);
    expect((await stateOf(host)).player.kits.torch).toBe(1);
    await guest.keyboard.press("Digit1");
  });

  await test.step("the guest falls and the host helps with E", async () => {
    await host.evaluate(() =>
      window.__forestTest.testPose({ x: 0, z: 5 }, Math.PI),
    );
    await expect
      .poll(async () => (await guestOnHost(host)).position.z)
      .toBeCloseTo(3, 0);
    await changeGuest(host, { hp: 0 });
    await expect(guest.locator("#fallen-title")).toHaveText("Tu parkritai");
    await expect(host.locator("#target")).toContainText("Padėti atsikelti");
    await expect(host.locator("#rescue")).toContainText("Ona · 2 m");
    await expect(guest.locator("#rescue")).toBeHidden();
    // The host looks at the friend, so the arrow points straight up.
    await expect(host.locator("#rescue .friend-arrow")).toHaveCSS(
      "transform",
      /matrix\((1|0\.99)/,
    );
    await host.screenshot({ path: "test-results/coop-friend-down.png" });
    await guest.screenshot({ path: "test-results/coop-fallen.png" });
    await host.keyboard.press("KeyE");
    await expect(host.locator("#fallen-title")).toHaveText("Keli: Ona");
    await expect
      .poll(async () => (await guestOnHost(host)).condition, {
        timeout: 15000,
      })
      .toBe("up");
    await expect(guest.locator("#fallen")).toBeHidden();
    await expect(host.locator("#rescue")).toBeHidden();
  });

  await test.step("the host sees the guest on top of a fence", async () => {
    const { position, yaw } = freePlace("fence", 12);
    await host.evaluate(
      (fence) =>
        void window.__forestTest.testSim()!.state.structures.push(fence),
      { id: "B900", kind: "fence" as const, position, yaw },
    );
    await expect
      .poll(async () => (await stateOf(guest)).structures.length)
      .toBe(1);
    await guest.evaluate(
      ([place, height]) =>
        window.__forestTest.testPose(place.position, place.yaw, height),
      [{ position, yaw }, FENCE_HEIGHT + 0.3] as const,
    );
    const gapToFenceTop = async () =>
      Math.abs((await guestOnHost(host)).altitude - FENCE_HEIGHT);
    await expect.poll(gapToFenceTop, { timeout: 15000 }).toBeLessThan(0.15);
    await guest.waitForTimeout(1000);
    expect(await gapToFenceTop()).toBeLessThan(0.15);
    await host.evaluate(
      () => void window.__forestTest.testSim()!.state.structures.pop(),
    );
  });

  await test.step("the world goes on while the host reads the menu", async () => {
    await host.keyboard.press("KeyP");
    await expect(host.locator("#pause-kicker")).toContainText("NESUSTOJA");
    const { elapsed } = await stateOf(host);
    await expect
      .poll(async () => (await stateOf(guest)).elapsed)
      .toBeGreaterThan(elapsed + 0.5);
    await host.locator("#resume").click();
  });

  await test.step("the game ends for both when nobody stands", async () => {
    await host.evaluate(() => {
      const { state } = window.__forestTest.testSim()!;
      state.player.hp = state.companions[0]!.hp = 0;
    });
    await expect(host.locator("#death-menu")).toBeVisible();
    await expect(guest.locator("#death-menu")).toBeVisible();
  });
  expect(errors).toEqual([]);
});
test("a guest keeps the own save and hears when the host leaves", async ({
  context,
}) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  const { host, code } = await hostGame(context, errors);
  const guest = await openMenu(context, errors);
  await joinGame(guest, { name: "Ona", code: "ZZZZZZ" });
  await expect(guest.locator("#party-status")).toContainText("nėra", {
    timeout: 10000,
  });
  await joinGame(guest, { name: "Ona", code });
  await expect(guest.locator("#hud")).toBeVisible({ timeout: 60000 });
  await host.keyboard.press("KeyP");
  await host.locator("#save-exit").click();
  await expect(guest.locator("#menu")).toBeVisible({ timeout: 15000 });
  await expect(guest.locator("#party-status")).toContainText("Šeimininkas");
  const save = await guest.evaluate(
    () => JSON.parse(localStorage.getItem("forest99:save:v1")!) as State,
  );
  expect(save.player.name).toBe("Jonas");
  expect(save.companions.map(({ name }) => name)).toEqual(["Ona"]);
  expect(errors).toEqual([]);
});
