import { expect, test, type Page } from "@playwright/test";
import { TABLE_LOGS } from "../../src/domain/constants";
import { spawnEnemy } from "../../src/domain/enemies";
import { towards } from "../../src/domain/math";
import { createState } from "../../src/domain/rules";
import {
  GRINDER,
  TABLE,
  TOWER_HEIGHT,
  type Place,
} from "../../src/domain/structures";
import type { State, StructureKind, Vec2 } from "../../src/domain/types";
import { freePlace, placeBefore, SEED } from "./places";
const EXPECTED_MESSAGES = /WebGPU is not available|GL Driver Message/;
function quietState(changes: Partial<State> = {}) {
  const state = createState(SEED);
  Object.assign(state, { elapsed: 40, nextHuntAt: 1e9, enemies: [] }, changes);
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
const faceFurniture = (page: Page, furniture: Place) => {
  const { position, yaw } = placeBefore(furniture);
  return pose(page, position, yaw);
};
const click = async (page: Page) => {
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.up();
};
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/${name}.png` });
/** Every kind has its own free place, whatever is built first. */
const BUILDING_SITES: Record<StructureKind, Place> = {
  torch: freePlace("torch", 8, 0.9),
  tower: freePlace("tower", 10, 1.8),
  gate: freePlace("gate", 9, 2.7),
  fence: freePlace("fence", 12, 3.6),
  trap: freePlace("trap", 9, 4.4),
  bell: freePlace("bell", 9, 5.2),
};
test("logs build the table, planks become a fence, a torch, a tower and a gate", async ({
  page,
}) => {
  test.setTimeout(180000);
  const state = quietState({ tableLogs: TABLE_LOGS - 2, planks: 0 });
  state.player.bag = 3;
  state.player.inventory = ["log", "log", "coal", "log"];
  const errors = await open(page, state);
  await picture(page, "workshop-start");

  await test.step("E throws logs into the blueprint", async () => {
    await faceFurniture(page, TABLE);
    await expect(page.locator("#target")).toContainText("13/15");
    await page.waitForTimeout(400);
    await picture(page, "workshop-blueprint");
    await page.keyboard.press("KeyE");
    await expect(page.locator("#target")).toContainText("14/15");
    await page.keyboard.press("KeyE");
    await expect(page.locator("#target")).toHaveText("E · Gaminti");
  });

  await test.step("the saw turns a log into two planks", async () => {
    await faceFurniture(page, GRINDER);
    await expect(page.locator("#target")).toContainText("lentpjūvę");
    await page.keyboard.press("KeyE");
    await expect(page.locator("#plank-count")).toHaveText("2");
    await page.waitForTimeout(400);
    await picture(page, "workshop-saw");
  });

  await test.step("the table shows what is affordable and crafts", async () => {
    await faceFurniture(page, TABLE);
    await expect(page.locator("#target")).toHaveText("E · Gaminti");
    await page.keyboard.press("KeyE");
    await expect(page.locator("#crafting")).toBeVisible();
    await expect(page.locator('[data-recipe="torch"]')).toBeEnabled();
    await expect(page.locator('[data-recipe="fence"]')).toBeDisabled();
    await picture(page, "workshop-recipes-poor");
    await page.keyboard.press("Digit2");
    await expect(page.locator("#plank-count")).toHaveText("0");
    expect((await stateOf(page)).player.inventory).toEqual([]);
    await page.evaluate(
      () => (window.__forestTest.testSim()!.state.planks = 76),
    );
    await expect(page.locator('[data-recipe="tower"]')).toBeEnabled();
    await page.keyboard.press("Digit1");
    await page.keyboard.press("Digit3");
    await page.keyboard.press("Digit4");
    await expect(page.locator("#plank-count")).toHaveText("24");
    await picture(page, "workshop-recipes");
    await page.keyboard.press("KeyE");
    await expect(page.locator("#crafting")).toBeHidden();
    expect((await stateOf(page)).player.kits).toMatchObject({
      fence: 1,
      torch: 1,
      tower: 1,
      gate: 1,
    });
  });

  await test.step("a click builds the previewed kit, R picks the next", async () => {
    await page.keyboard.press("Digit4");
    const built: StructureKind[] = [];
    while (built.length < 4) {
      const kind = (await stateOf(page)).player.kit;
      built.push(kind);
      const place = BUILDING_SITES[kind];
      await pose(page, place.position, place.yaw);
      await expect(page.locator("#target")).toContainText("Pastatyti");
      await page.waitForTimeout(300);
      await picture(page, `workshop-preview-${kind}`);
      await click(page);
      await expect
        .poll(async () => (await stateOf(page)).structures.length)
        .toBe(built.length);
      await page.waitForTimeout(300);
      await picture(page, `workshop-built-${kind}`);
      await page.keyboard.press("KeyR");
    }
    expect(built.sort()).toEqual(["fence", "gate", "torch", "tower"]);
  });

  await test.step("slot 4 shows all kits in place of the bag", async () => {
    await expect(page.locator("#kits")).toBeVisible();
    await expect(page.locator("#bag")).toBeHidden();
    await expect(page.locator("#selected-kit")).toHaveText("Nieko nepagaminta");
    await page.evaluate(() =>
      Object.assign(window.__forestTest.testSim()!.state.player.kits, {
        fence: 3,
        gate: 2,
        torch: 1,
      }),
    );
    await expect(page.locator("#kit-total")).toHaveText("6");
    await expect(page.locator('[data-kit="tower"]')).toBeDisabled();
    await expect(page.locator('[data-kit="fence"]')).toContainText("3");
    const selected = page.locator("#selected-kit");
    await page.locator('[data-kit="gate"]').click();
    await expect(selected).toHaveText("Vartai · 2");
    await page.mouse.move(400, 300);
    await page.mouse.wheel(0, 100);
    await expect(selected).toHaveText("Aukšta tvora · 3");
    await page.waitForTimeout(200);
    await page.mouse.wheel(0, -100);
    await expect(selected).toHaveText("Vartai · 2");
    await picture(page, "workshop-kits");
    await page.keyboard.press("Digit1");
    await expect(page.locator("#bag")).toBeVisible();
    await expect(page.locator("#kits")).toBeHidden();
    await page.keyboard.press("Digit4");
  });

  await test.step("G puts the kit on the ground as a crate, E takes it", async () => {
    await page.evaluate(() =>
      Object.assign(window.__forestTest.testSim()!.state.player.kits, {
        fence: 0,
        gate: 2,
        torch: 1,
      }),
    );
    const place = freePlace("fence", 20);
    await pose(page, place.position, place.yaw);
    await page.evaluate(() => {
      window.__forestTest.testSim()!.state.player.pitch = -0.45;
    });
    const hand = async () => {
      const { kit, kits } = (await stateOf(page)).player;
      return [kit, kits[kit]];
    };
    while ((await hand())[0] !== "gate") await page.keyboard.press("KeyR");
    await expect(page.locator("#target")).toContainText("G · Išmesti");
    await page.keyboard.press("KeyG");
    await expect(page.locator("#target")).toHaveText("E · Paimti dėžę: Vartai");
    await page.keyboard.press("KeyG");
    await expect.poll(hand).toEqual(["torch", 1]);
    expect((await stateOf(page)).crates.map(({ kind }) => kind)).toEqual([
      "gate",
      "gate",
    ]);
    await page.keyboard.press("Digit1");
    await page.waitForTimeout(400);
    await picture(page, "workshop-crates");
    await page.keyboard.press("KeyE");
    await expect
      .poll(async () => (await stateOf(page)).player.kits.gate)
      .toBe(1);
    expect((await stateOf(page)).crates).toHaveLength(1);
    expect((await stateOf(page)).player.inventory).toEqual([]);
  });

  await test.step("X takes the fence back", async () => {
    const fence = (await stateOf(page)).structures.find(
      ({ kind }) => kind === "fence",
    )!;
    await pose(
      page,
      towards(fence.position, fence.yaw, 1.6),
      fence.yaw + Math.PI,
    );
    await page.keyboard.press("Digit1");
    await expect(page.locator("#target")).toContainText("X · Išardyti");
    await page.keyboard.press("KeyX");
    await expect
      .poll(async () => (await stateOf(page)).player.kits.fence)
      .toBe(1);
  });
  expect(errors).toEqual([]);
});
/** A tower with a player who stands in front of its ladder. */
function towerScene(changes: Partial<State> = {}) {
  const site = freePlace("tower", 14);
  const position = towards(site.position, site.yaw, 3.6);
  const yaw = site.yaw + Math.PI;
  const state = quietState({
    tableLogs: TABLE_LOGS,
    structures: [{ id: "B1", kind: "tower", position, yaw }],
    nextId: 5,
    ...changes,
  });
  state.player.position = towards(position, yaw, 3.4);
  state.player.yaw = site.yaw;
  return { state, tower: { position, yaw } };
}
test("W climbs the ladder, the save keeps the height, S goes down", async ({
  page,
}) => {
  test.setTimeout(120000);
  const { state } = towerScene();
  const errors = await open(page, state);
  const altitude = async () => (await stateOf(page)).player.altitude;
  await page.waitForTimeout(500);
  expect(await altitude()).toBe(0);
  await page.keyboard.down("KeyW");
  await expect.poll(altitude, { timeout: 15000 }).toBeGreaterThan(3.6);
  await page.waitForTimeout(700);
  await page.keyboard.up("KeyW");
  await page.waitForTimeout(500);
  const top = await altitude();
  expect(Math.abs(top - TOWER_HEIGHT)).toBeLessThan(0.6);
  await picture(page, "tower-top");
  await page.keyboard.press("KeyC");
  await page.waitForTimeout(400);
  await picture(page, "tower-top-third-person");
  await page.keyboard.press("KeyC");
  await page.keyboard.down("KeyS");
  await expect.poll(altitude, { timeout: 15000 }).toBe(0);
  await page.keyboard.up("KeyS");
  expect(errors).toEqual([]);
});
test("a wolf waits below the tower, a wild human climbs after the player", async ({
  page,
}) => {
  test.setTimeout(120000);
  const { state, tower } = towerScene({
    // At night the cold itself would hurt, because the tower is outside the ring.
    elapsed: 40,
    fuel: 60,
  });
  const torchAt = towards(
    towards(tower.position, tower.yaw, 2.6),
    tower.yaw + Math.PI / 2,
    2.2,
  );
  state.structures.push({ id: "B2", kind: "torch", position: torchAt, yaw: 0 });
  state.player.position = towards(tower.position, tower.yaw, -0.9);
  Object.assign(state.player, {
    altitude: TOWER_HEIGHT,
    yaw: tower.yaw,
    pitch: -0.5,
  });
  const spawn = (kind: "wolf" | "human", metres: number) =>
    spawnEnemy(state, {
      kind,
      level: 1,
      position: towards(tower.position, tower.yaw, metres),
      mode: "attack",
      raid: kind === "human",
    });
  spawn("wolf", 7);
  const errors = await open(page, state);
  await page.waitForTimeout(4000);
  await picture(page, "tower-wolf");
  expect((await stateOf(page)).player.hp).toBe(100);
  expect((await stateOf(page)).player.altitude).toBeGreaterThan(3);
  await page.evaluate(
    (human) => {
      window.__forestTest.testSim()!.state.enemies = [human];
    },
    spawn("human", 8),
  );
  const human = async () => (await stateOf(page)).enemies[0]!;
  await expect
    .poll(async () => (await human()).altitude, { timeout: 15000 })
    .toBeGreaterThan(1.5);
  await picture(page, "tower-human-ladder");
  await expect
    .poll(async () => (await stateOf(page)).player.hp, { timeout: 15000 })
    .toBeLessThan(100);
  await picture(page, "tower-human-top");
  expect(errors).toEqual([]);
});
