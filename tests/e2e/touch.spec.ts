import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { createState } from "../../src/domain/rules";
import { TABLE, type Place } from "../../src/domain/structures";
import type { State } from "../../src/domain/types";
import { freePlace, freeSeedPlace, placeBefore } from "./places";
type Finger = { x: number; y: number; id: number };
const PHONES = {
  smallest: { width: 640, height: 360 },
  small: { width: 667, height: 375 },
  large: { width: 932, height: 430 },
};
const LEFT_THUMB = { x: 110, y: 270, id: 1 };
const RIGHT_THUMB = { x: 420, y: 160, id: 2 };
test.describe.configure({ mode: "parallel" });
test.use({
  viewport: PHONES.small,
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
  actionTimeout: 8000,
});
/** Fingers of a real touch screen. Playwright itself knows only single taps. */
class Hand {
  private fingers: Finger[] = [];
  private constructor(private session: CDPSession) {}
  static async on(page: Page) {
    return new Hand(await page.context().newCDPSession(page));
  }
  async down(finger: Finger) {
    this.fingers.push(finger);
    await this.send("touchStart", this.fingers);
  }
  async move(finger: Finger) {
    this.fingers = this.fingers.map((f) => (f.id === finger.id ? finger : f));
    await this.send("touchMove", this.fingers);
  }
  /** Chrome lifts exactly the fingers that the event names. */
  async up({ id }: Pick<Finger, "id">) {
    const lifted = this.fingers.filter((finger) => finger.id === id);
    this.fingers = this.fingers.filter((finger) => finger.id !== id);
    await this.send("touchEnd", lifted);
  }
  private async send(
    type: "touchStart" | "touchMove" | "touchEnd",
    touchPoints: Finger[],
  ) {
    await this.session.send("Input.dispatchTouchEvent", { type, touchPoints });
  }
}
async function continueFrom(page: Page, state: State, address = "/?test=1") {
  await page.addInitScript(
    (save) => localStorage.setItem("forest99:save:v1", JSON.stringify(save)),
    state,
  );
  await page.goto(address);
  await expect(page.locator("#loading")).toBeHidden({ timeout: 60000 });
  await page.locator("#continue-game").tap();
  await expect(page.locator("#hud")).toBeVisible({ timeout: 30000 });
}
const playerOf = (page: Page) =>
  page.evaluate(() => window.__forestTest.testState()!.player);
const pose = (page: Page, place: Place) =>
  page.evaluate(
    ({ position, yaw }) => window.__forestTest.testPose(position, yaw),
    place,
  );
const command = (page: Page, name: string) =>
  page.locator(`[data-command="${name}"]`);
async function middleOf(page: Page, selector: string) {
  const box = (await page.locator(selector).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
function quietState(changes: Partial<State["player"]> = {}) {
  const state = createState(18321);
  Object.assign(state, { nextHuntAt: 9999, enemies: [] });
  Object.assign(state.player, { position: { x: 0, z: 3.5 }, yaw: Math.PI });
  Object.assign(state.player, changes);
  return state;
}
/** Buttons that cover each other cannot be pressed with a thumb. */
const overlaps = (page: Page) =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll("#hud button")]
      .filter((button) => button.checkVisibility())
      .map((button) => ({
        name: button.id || button.outerHTML.slice(0, 70),
        box: button.getBoundingClientRect(),
      }));
    const outside = boxes.filter(
      ({ box }) =>
        box.left < 0 ||
        box.top < 0 ||
        box.right > innerWidth ||
        box.bottom > innerHeight,
    );
    const pairs = boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter(
          (b) =>
            a.box.left < b.box.right - 1 &&
            b.box.left < a.box.right - 1 &&
            a.box.top < b.box.bottom - 1 &&
            b.box.top < a.box.bottom - 1,
        )
        .map((b) => `${a.name} × ${b.name}`),
    );
    return [...pairs, ...outside.map(({ name }) => `outside: ${name}`)];
  });
async function expectFreeButtons(page: Page) {
  for (const [name, size] of Object.entries(PHONES)) {
    await page.setViewportSize(size);
    expect(await overlaps(page), name).toEqual([]);
  }
  await page.setViewportSize(PHONES.small);
}
test("two thumbs walk, sprint, look, hit and change tools at once", async ({
  page,
}) => {
  test.setTimeout(60000);
  await continueFrom(page, quietState({ position: { x: 20, z: 20 } }));
  const hand = await Hand.on(page);
  const before = await playerOf(page);
  await hand.down(LEFT_THUMB);
  await hand.move({ ...LEFT_THUMB, y: LEFT_THUMB.y - 50 });
  await expect
    .poll(async () => {
      const { position } = await playerOf(page);
      return Math.hypot(
        position.x - before.position.x,
        position.z - before.position.z,
      );
    })
    .toBeGreaterThan(0.7);
  expect((await playerOf(page)).stamina).toBe(100);
  await hand.move({ ...LEFT_THUMB, y: LEFT_THUMB.y - 85 });
  await expect
    .poll(async () => (await playerOf(page)).stamina)
    .toBeLessThan(99);
  await hand.down(RIGHT_THUMB);
  await hand.move({ ...RIGHT_THUMB, x: RIGHT_THUMB.x + 100 });
  await hand.up(RIGHT_THUMB);
  expect((await playerOf(page)).yaw).toBeCloseTo(before.yaw - 0.6, 1);
  const slot = { ...(await middleOf(page, '[data-slot="3"]')), id: 3 };
  await hand.down(slot);
  await hand.up(slot);
  await expect.poll(async () => (await playerOf(page)).slot).toBe(3);
  await expect(page.locator("#bag")).toBeVisible();
  const axe = { ...(await middleOf(page, '[data-slot="1"]')), id: 3 };
  await hand.down(axe);
  await hand.up(axe);
  await expect(page.locator("#bag")).toBeHidden();
  const attack = { ...(await middleOf(page, "#touch-attack")), id: 4 };
  await hand.down(attack);
  await expect
    .poll(async () => (await playerOf(page)).attackCooldown)
    .toBeGreaterThan(0);
  const yaw = (await playerOf(page)).yaw;
  await hand.move({ ...attack, x: attack.x - 50 });
  expect((await playerOf(page)).yaw).toBeCloseTo(yaw + 0.3, 1);
  await page.screenshot({ path: "test-results/touch-fight.png" });
  await hand.up(attack);
  await hand.up(LEFT_THUMB);
  const { position: stop } = await playerOf(page);
  await page.waitForTimeout(300);
  const { position: later } = await playerOf(page);
  expect(Math.hypot(later.x - stop.x, later.z - stop.z)).toBeLessThan(0.01);
});
test("the buttons jump, crouch, feed the fire, plant and throw away", async ({
  page,
}) => {
  test.setTimeout(60000);
  const state = quietState({ inventory: ["log", "coal", "seed", "log"] });
  await continueFrom(page, state);
  await command(page, "crouch").tap();
  await expect.poll(async () => (await playerOf(page)).isCrouching).toBe(true);
  await command(page, "jump").tap();
  await expect.poll(async () => (await playerOf(page)).isCrouching).toBe(false);
  await page.locator('[data-slot="3"]').tap();
  await page.locator('[data-index="1"]').tap();
  await expect(page.locator("#selected-item")).toContainText("Anglis");
  await page.screenshot({ path: "test-results/touch-bag.png" });
  await expectFreeButtons(page);
  await command(page, "feed").tap();
  await expect
    .poll(async () => (await playerOf(page)).inventory)
    .toEqual(["log", "seed", "log"]);
  await page.locator('[data-index="0"]').tap();
  await command(page, "drop").tap();
  await expect
    .poll(async () => (await playerOf(page)).inventory.length)
    .toBe(2);
  await expect(command(page, "plant")).toBeHidden();
  await pose(page, freeSeedPlace(40));
  await expect(command(page, "feed")).toBeHidden();
  await command(page, "plant").tap();
  await expect
    .poll(async () => (await playerOf(page)).inventory)
    .not.toContain("seed");
});
/** Notes every sign that the picture shows from now on. */
const watchSigns = (page: Page) =>
  page.evaluate(() => {
    const { view } = window.__forestTest as unknown as {
      view: {
        characters: { show(playerId: string, sign: string): void };
      };
    };
    const { characters } = view;
    const show = characters.show.bind(characters);
    characters.show = (playerId, sign) => {
      document.body.dataset.signs = `${document.body.dataset.signs ?? ""} ${sign}`;
      show(playerId, sign);
    };
  });
test("the buttons throw a spear, wave, point and write to friends", async ({
  page,
}) => {
  test.setTimeout(60000);
  await continueFrom(page, quietState({ javelins: 2 }), "/?test=1&net=tabs");
  await expect(command(page, "throwJavelin")).toContainText("Mesti 2");
  await expect(page.locator(".signals")).toBeHidden();
  await page.locator("#pause").tap();
  await page.locator("#invite").tap();
  await expect(page.locator("#room-code")).toHaveText(/^[A-Z0-9]{6}$/);
  await page.locator("#resume").tap();
  await expect(page.locator(".signals")).toBeVisible();
  await page.screenshot({ path: "test-results/touch-signals.png" });
  await expectFreeButtons(page);
  await command(page, "throwJavelin").tap();
  await expect.poll(async () => (await playerOf(page)).javelins).toBe(1);
  await watchSigns(page);
  await page.locator('[data-signal="wave"]').tap();
  await expect(page.locator("body")).toHaveAttribute("data-signs", /wave$/);
  await page.waitForTimeout(2500);
  await page.locator('[data-signal="point"]').tap();
  await expect(page.locator("body")).toHaveAttribute(
    "data-signs",
    /wave point$/,
  );
  await page.locator('[data-signal="chat"]').tap();
  await expect(page.locator("#chat-text")).toBeFocused();
  await page.screenshot({ path: "test-results/touch-chat.png" });
  await page.keyboard.type("Einam");
  await page.keyboard.press("Enter");
  await expect(page.locator("#messages .chat")).toContainText("Einam");
});
test("the table, a kit and a fence work without a keyboard", async ({
  page,
}) => {
  test.setTimeout(60000);
  const state = quietState({
    inventory: ["log"],
    hasCoat: true,
    hasArmor: true,
    hasPouch: true,
    hasBoots: true,
  });
  Object.assign(state, { tableLogs: 15, planks: 60 });
  await continueFrom(page, state);
  await pose(page, placeBefore(TABLE));
  await expect(command(page, "interact")).toContainText("Gaminti");
  await command(page, "interact").tap();
  await expect(page.locator("#crafting")).toBeVisible();
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-results/touch-crafting.png" });
  await expectFreeButtons(page);
  await page.locator('[data-recipe="fence"]').tap();
  await expect.poll(async () => (await playerOf(page)).kits.fence).toBe(1);
  await expect(command(page, "interact")).toContainText("Uždaryti");
  await command(page, "interact").tap();
  await expect(page.locator("#crafting")).toBeHidden();
  await pose(page, freePlace("fence", 12, 3.6));
  await page.locator('[data-slot="4"]').tap();
  await expect(page.locator("#touch-attack")).toContainText("Statyti");
  await expect(page.locator("#target")).toHaveText("Pastatyti: Aukšta tvora");
  await page.screenshot({ path: "test-results/touch-build.png" });
  await page.locator("#touch-attack").tap();
  await expect(command(page, "dismantle")).toBeVisible();
  await expect(page.locator("#target")).toHaveText("Išardyti: Aukšta tvora");
  await command(page, "dismantle").tap();
  await expect.poll(async () => (await playerOf(page)).kits.fence).toBe(1);
});
test("pause, settings and full screen are in reach", async ({ page }) => {
  test.setTimeout(60000);
  await continueFrom(page, quietState());
  const isFull = () => page.evaluate(() => !!document.fullscreenElement);
  await page.locator(".top-right [data-fullscreen]").tap();
  await expect.poll(isFull).toBe(true);
  await page.locator("#pause").tap();
  await expect(page.locator("#pause-menu")).toBeVisible();
  await page.locator("#touch-camera").tap();
  await expect(page.locator("#touch-camera")).toHaveText("Kamera: 3 asmuo");
  await page.locator("#touch-quality").tap();
  await expect(page.locator("#touch-quality")).toHaveText("Grafika: Greita");
  await page.screenshot({ path: "test-results/touch-pause.png" });
  await page.locator("#pause-menu [data-fullscreen]").tap();
  await expect.poll(isFull).toBe(false);
  await page.locator("#resume").tap();
  await expect(page.locator("#pause-menu")).toBeHidden();
});
test("a player on a phone can open a room for friends", async ({ page }) => {
  await page.goto("/?test=1&net=tabs");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 60000 });
  await page.locator("#create-room").tap();
  await expect(page.locator("#hud")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#team")).toContainText("Kambarys");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/touch-room.png" });
  await page.locator("#pause").tap();
  await expect(page.locator("#room-code")).toHaveText(/^[A-Z0-9]{6}$/);
});
test("a phone that stands upright pauses the game", async ({ page }) => {
  test.setTimeout(60000);
  await continueFrom(page, quietState());
  await page.setViewportSize({ width: 375, height: 667 });
  await expect(page.locator("#turn-device")).toBeVisible();
  await expect(page.locator("#pause-menu")).toBeVisible();
  await page.screenshot({ path: "test-results/touch-portrait.png" });
  await page.setViewportSize(PHONES.small);
  await expect(page.locator("#turn-device")).toBeHidden();
  await page.locator("#resume").tap();
  await expect(page.locator("#pause-menu")).toBeHidden();
});
test("a browser without full screen explains the way around", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(Element.prototype, "requestFullscreen");
  });
  await page.goto("/?test=1");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 60000 });
  await page.screenshot({ path: "test-results/touch-menu.png" });
  for (const choice of ["#difficulty-note", "#new-game"])
    await expect(page.locator(choice)).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#menu .controls")).toBeHidden();
  await page.locator(".touch-guide").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/touch-guide.png" });
  await page.locator("#menu [data-fullscreen]").tap();
  await expect(page.locator("#fullscreen-help")).toBeVisible();
  await page.screenshot({ path: "test-results/touch-help.png" });
  await page.locator("#close-fullscreen-help").tap();
  await expect(page.locator("#fullscreen-help")).toBeHidden();
});
