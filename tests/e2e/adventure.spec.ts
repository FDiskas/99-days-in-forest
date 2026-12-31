import { expect, test, type Page } from "@playwright/test";
import { CONFIG } from "../../src/config";
import {
  DAY_SECONDS,
  DAYLIGHT_SECONDS,
  RADIO_PARTS,
  TABLE_LOGS,
} from "../../src/domain/constants";
import { spawnEnemy } from "../../src/domain/enemies";
import { chestsOf } from "../../src/domain/landmarks";
import { angleTo, towards } from "../../src/domain/math";
import { createState } from "../../src/domain/rules";
import { RADIO, TABLE } from "../../src/domain/structures";
import type { EnemyKind, State, Vec2 } from "../../src/domain/types";
import {
  nightKindOf,
  stormOfDay,
  type NightKind,
} from "../../src/domain/weather";
import { generateWorld } from "../../src/domain/world";
import { freePlace, placeBefore, SEED } from "./places";
const EXPECTED_MESSAGES = /WebGPU is not available|GL Driver Message/;
const world = generateWorld(SEED);
const MIDNIGHT = DAYLIGHT_SECONDS + 55;
const momentOf = (day: number, second: number) =>
  (day - 1) * DAY_SECONDS + second;
function quietState(changes: Partial<State> = {}) {
  const state = createState(SEED);
  const isQuiet = { nextHuntAt: 1e9, scoutDay: 1e6, raidDay: 1e6 };
  Object.assign(state, { elapsed: 60, enemies: [] }, isQuiet, changes);
  return state;
}
async function open(page: Page, state: State) {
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
const stateOf = (page: Page) =>
  page.evaluate(() => window.__forestTest.testState()!);
const pose = (page: Page, position: Vec2, yaw: number) =>
  page.evaluate(([at, turn]) => window.__forestTest.testPose(at, turn), [
    position,
    yaw,
  ] as const);
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/${name}.png` });
const settle = (page: Page, milliseconds = 700) =>
  page.waitForTimeout(milliseconds);
/** The first quiet day with this kind of night. */
function dayOf(kind: NightKind) {
  for (let day = CONFIG.specialNights.firstDay; day < 99; day++)
    if (nightKindOf(SEED, day) === kind && !stormOfDay(SEED, day)) return day;
  throw new Error("No such night");
}

test("every landmark stands in its clearing and gives a part of the radio", async ({
  page,
}) => {
  test.setTimeout(120000);
  const errors = await open(page, quietState());
  for (const { kind, position, yaw } of world.landmarks) {
    const place = towards(position, yaw + 0.45, 13);
    await pose(page, place, angleTo(place, position));
    await settle(page);
    await picture(page, `landmark-${kind}`);
  }
  expect((await stateOf(page)).foundLandmarks).toHaveLength(
    world.landmarks.length,
  );
  const [chest] = chestsOf(world.landmarks[0]!);
  const from = towards(chest!.position, world.landmarks[0]!.yaw, 1.8);
  await pose(page, from, angleTo(from, chest!.position));
  await page.keyboard.press("KeyE");
  await settle(page, 300);
  await picture(page, "landmark-chest");
  await page.keyboard.press("KeyE");
  await expect
    .poll(async () => (await stateOf(page)).player.inventory)
    .toEqual(["part"]);
  expect(errors).toEqual([]);
});

test("smoke and light lead from the camp to the landmarks", async ({
  page,
}) => {
  const errors = await open(page, quietState({ fuel: 400 }));
  const [nearest, second] = world.landmarks;
  const camp = { x: 0, z: 6 };
  await pose(page, camp, angleTo(camp, nearest!.position));
  await settle(page);
  await picture(page, "smoke-from-camp");
  const near = towards(nearest!.position, nearest!.yaw + 0.5, 45);
  await pose(page, near, angleTo(near, nearest!.position));
  await settle(page);
  await picture(page, "smoke-from-45m");
  const far = towards(second!.position, second!.yaw, 90);
  await pose(page, far, angleTo(far, second!.position));
  await settle(page);
  await picture(page, "smoke-from-90m");
  expect(errors).toEqual([]);
});

test("a tree falls over and leaves its wood", async ({ page }) => {
  const errors = await open(page, quietState());
  const tree = world.trees.find(
    ({ level, position }) =>
      level === 1 && Math.hypot(position.x, position.z) > 30,
  )!;
  const from = towards(tree.position, 0.4, 2.2);
  await pose(page, from, angleTo(from, tree.position));
  await page.evaluate(
    (id) => (window.__forestTest.testSim()!.state.treeHp[id] = 4),
    tree.id,
  );
  await settle(page, 300);
  await page.mouse.move(640, 300);
  await page.mouse.down();
  await settle(page, 120);
  await page.mouse.up();
  await picture(page, "tree-1-chips");
  await settle(page, CONFIG.weapons.attackCooldownSeconds * 1000);
  await page.mouse.down();
  await settle(page, 60);
  await page.mouse.up();
  for (const [name, wait] of [
    ["tree-2-crack", 500],
    ["tree-3-fall", 550],
    ["tree-4-down", 500],
  ] as const) {
    await settle(page, wait);
    await picture(page, name);
  }
  await settle(page, 2600);
  await picture(page, "tree-5-wood");
  const { drops, player } = await stateOf(page);
  expect(player.deeds.trees).toBe(1);
  expect(drops.filter(({ kind }) => kind === "log")).toHaveLength(3);
  expect(errors).toEqual([]);
});

test("the new enemies look different from each other", async ({ page }) => {
  const state = quietState({ fuel: 400 });
  const errors = await open(page, state);
  const kinds: EnemyKind[] = ["thrower", "human", "brute", "chief"];
  const place = { x: 0, z: 40 };
  const line = kinds.map((kind, i) => {
    const enemy = spawnEnemy(state, {
      kind,
      level: 1,
      position: { x: (i - 1.5) * 1.5 - 1.5, z: 35 },
    });
    return { ...enemy, heading: 0 };
  });
  await pose(page, place, Math.PI);
  await page.evaluate((enemies) => {
    const sim = window.__forestTest.testSim()!;
    Object.assign(sim, { step: () => {} });
    sim.state.enemies = enemies;
  }, line);
  await settle(page, 900);
  await picture(page, "enemies");
  expect(errors).toEqual([]);
});

for (const kind of ["calm", "fog", "bloodMoon", "frost"] as const)
  test(`the ${kind} night has its own light`, async ({ page }) => {
    const elapsed = momentOf(dayOf(kind), MIDNIGHT);
    const errors = await open(page, quietState({ fuel: 400, elapsed }));
    await pose(page, { x: 3, z: 9 }, Math.PI * 0.72);
    await page.evaluate(
      () => (window.__forestTest.testSim()!.state.player.pitch = 0.12),
    );
    await settle(page, 1000);
    await picture(page, `night-${kind}`);
    await pose(page, { x: -20, z: 30 }, Math.atan2(40, -34));
    await page.evaluate(
      () => (window.__forestTest.testSim()!.state.player.pitch = 0.55),
    );
    await settle(page);
    await picture(page, `moon-${kind}`);
    expect(errors).toEqual([]);
  });

test("the table makes traps, bells, coats and throwing spears", async ({
  page,
}) => {
  const state = quietState({ tableLogs: TABLE_LOGS, planks: 40 });
  state.player.bag = 3;
  state.player.inventory = [
    ...Array<"bone">(3).fill("bone"),
    ...Array<"pelt">(4).fill("pelt"),
    "part",
    "part",
  ];
  const errors = await open(page, state);
  const table = placeBefore(TABLE);
  await pose(page, table.position, table.yaw);
  await page.keyboard.press("KeyE");
  await expect(page.locator("#crafting")).toBeVisible();
  await settle(page, 300);
  await picture(page, "crafting");
  for (const digit of [5, 6, 7, 8]) {
    await page.keyboard.press(`Digit${digit}`);
    await settle(page, 120);
  }
  const { player } = await stateOf(page);
  expect(player.kits).toMatchObject({ trap: 1, bell: 1 });
  expect(player).toMatchObject({ hasCoat: true, javelins: 3 });
  expect(player.inventory).toEqual(["part"]);
  await page.keyboard.press("KeyE");
  await page.keyboard.press("Digit4");
  for (const kind of ["trap", "bell"] as const) {
    const site = freePlace(kind, 9, kind === "trap" ? 0 : 1.4);
    await pose(page, site.position, site.yaw);
    await page.evaluate(
      (kit) => (window.__forestTest.testSim()!.state.player.kit = kit),
      kind,
    );
    await settle(page, 250);
    await page.mouse.move(640, 300);
    await page.mouse.down();
    await page.mouse.up();
    await settle(page);
    await picture(page, `built-${kind}`);
  }
  expect((await stateOf(page)).structures.map(({ kind }) => kind)).toEqual([
    "trap",
    "bell",
  ]);
  await page.keyboard.press("KeyT");
  await settle(page, 90);
  await picture(page, "throw");
  await settle(page, 1800);
  const after = await stateOf(page);
  expect(after.player.javelins).toBe(2);
  expect(after.drops.some(({ kind }) => kind === "javelin")).toBe(true);
  await page.keyboard.press("KeyC");
  await settle(page, 900);
  await picture(page, "coat");
  expect(errors).toEqual([]);
});

test("signs of the hand are visible from both cameras", async ({ page }) => {
  const errors = await open(page, quietState());
  await pose(page, { x: 0, z: 9 }, Math.PI);
  for (const camera of ["own", "behind"]) {
    for (const [key, name] of [
      ["KeyV", "wave"],
      ["KeyB", "point"],
    ] as const) {
      await page.keyboard.press(key);
      await settle(page, 600);
      await picture(page, `sign-${name}-${camera}`);
      await settle(page, 2000);
    }
    await page.keyboard.press("KeyC");
    await settle(page, 600);
  }
  expect(errors).toEqual([]);
});

test("parts repair the radio, a call brings the siege and help ends it", async ({
  page,
}) => {
  test.setTimeout(120000);
  const callDay = CONFIG.finale.firstCallDay;
  const state = quietState({
    elapsed: momentOf(callDay, 60),
    fuel: 800,
    radioParts: RADIO_PARTS - 1,
  });
  state.player.inventory = ["part"];
  const errors = await open(page, state);
  const radio = placeBefore(RADIO);
  await pose(page, radio.position, radio.yaw);
  await expect(page.locator("#target")).toContainText("Įdėti radijo detalę");
  await picture(page, "radio-broken");
  await page.keyboard.press("KeyE");
  await expect(page.locator("#target")).toContainText("Kviesti pagalbą");
  await settle(page, 300);
  await picture(page, "radio-whole");
  await page.keyboard.press("KeyE");
  await expect
    .poll(async () => (await stateOf(page)).siegeDay)
    .toBe(callDay + 1);
  await expect(page.locator("#objective")).toContainText("Ruoškis");
  // The next morning, and then the end of the last night.
  await page.evaluate(
    (time) => (window.__forestTest.testSim()!.state.elapsed = time),
    momentOf(callDay + 1, -0.3),
  );
  await expect(page.locator("#dawn")).toBeVisible();
  await settle(page, 1200);
  await picture(page, "dawn");
  await page.evaluate(
    (time) => (window.__forestTest.testSim()!.state.elapsed = time),
    momentOf(callDay + 2, -0.3),
  );
  await expect(page.locator("#rescue-menu")).toBeVisible();
  await picture(page, "rescue");
  await page.locator("#play-on").click();
  await expect(page.locator("#hud")).toBeVisible();
  await expect(page.locator("#rescue-menu")).toBeHidden();
  expect((await stateOf(page)).isRescued).toBe(true);
  expect(errors).toEqual([]);
});

test("the last screen tells why the player died and what to try next", async ({
  page,
}) => {
  const state = quietState({ elapsed: momentOf(3, MIDNIGHT) });
  state.player.hp = 0.2;
  state.player.deeds = { kills: 4, trees: 11, metres: 3240 };
  const errors = await open(page, state);
  await expect(page.locator("#death-menu")).toBeVisible({ timeout: 20000 });
  await expect(page.locator("#death-cause")).toHaveText("Tave pražudė šaltis.");
  await expect(page.locator("#death-tallies")).toContainText("3,2 km");
  await expect(page.locator("#next-goal")).not.toBeEmpty();
  await picture(page, "death");
  expect(errors).toEqual([]);
});
