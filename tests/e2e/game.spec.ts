import { test, expect, type Page } from "@playwright/test";
import { AUDIO_FILES } from "../../src/audio/sound-files";
import {
  DAYLIGHT_SECONDS,
  PLANT_GROWTH_SECONDS,
} from "../../src/domain/constants";
import { spawnEnemy } from "../../src/domain/enemies";
import { createState } from "../../src/domain/rules";
import type { EnemyKind, State } from "../../src/domain/types";
import { generateWorld } from "../../src/domain/world";
import type { Game } from "../../src/game";
declare global {
  interface Window {
    __forestTest: Game;
  }
}
/** Computers without WebGPU report the fallback, and slow drivers their speed. */
const EXPECTED_MESSAGES = /WebGPU is not available|GL Driver Message/;
function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    const text = message.text();
    if (/WebGL|shader|THREE/i.test(text) && !EXPECTED_MESSAGES.test(text))
      errors.push(text);
  });
  return errors;
}
/** Opens the game with a prepared save and continues it. */
async function continueFrom(page: Page, state: State) {
  await page.addInitScript(
    (save) => localStorage.setItem("forest99:save:v1", JSON.stringify(save)),
    state,
  );
  await page.goto("/?test=1");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 60000 });
  await page.locator("#continue-game").click();
  await expect(page.locator("#hud")).toBeVisible({ timeout: 30000 });
}
const playerOf = (page: Page) =>
  page.evaluate(() => window.__forestTest.testState()!.player);
/** A quiet world with one enemy straight ahead of the player. */
function duel(kind: EnemyKind, elapsed: number) {
  const state = createState(18321);
  Object.assign(state, { elapsed, nextHuntAt: elapsed + 9999 });
  Object.assign(state.player, { position: { x: 25, z: 20 }, yaw: 1 });
  spawnEnemy(state, {
    kind,
    level: 1,
    position: { x: 25 + Math.sin(1) * 9, z: 20 + Math.cos(1) * 9 },
    mode: "attack",
    raid: kind === "human",
  });
  return state;
}
for (const kind of ["wolf", "bear", "human"] as const)
  test(`${kind} charges, hurts and is hurt by real mouse clicks`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    const errors = collectErrors(page);
    await continueFrom(page, duel(kind, 60));
    await expect
      .poll(async () => (await playerOf(page)).hp, { timeout: 15000 })
      .toBeLessThan(100);
    await page.screenshot({ path: `test-results/${kind}-attack.png` });
    const enemyHp = () =>
      page.evaluate(() => window.__forestTest.testState()!.enemies[0]?.hp ?? 0);
    const before = await enemyHp();
    await page.mouse.move(400, 300);
    await page.mouse.down();
    await expect.poll(enemyHp, { timeout: 15000 }).toBeLessThan(before);
    await page.mouse.up();
    expect(errors).toEqual([]);
  });
test("the wheel changes the tool once for each notch", async ({ page }) => {
  test.setTimeout(90000);
  const state = createState(18321);
  state.nextHuntAt = 9999;
  await continueFrom(page, state);
  const slot = async () => (await playerOf(page)).slot;
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 100);
  await expect.poll(slot).toBe(2);
  await page.waitForTimeout(200);
  await page.mouse.wheel(100, 0);
  await page.mouse.wheel(0, 4);
  await page.waitForTimeout(200);
  expect(await slot()).toBe(2);
  await page.mouse.wheel(0, -100);
  await expect.poll(slot).toBe(1);
});
test("a planted seed grows in sight for three days and can be felled", async ({
  page,
}) => {
  test.setTimeout(90000);
  const errors = collectErrors(page);
  const state = createState(18321);
  Object.assign(state, { elapsed: 60, nextHuntAt: 1e9 });
  Object.assign(state.player, {
    position: { x: 25, z: 20 },
    yaw: 1,
    axe: 3,
    inventory: ["seed"],
  });
  await continueFrom(page, state);
  await page.keyboard.press("KeyF");
  const plants = () =>
    page.evaluate(() => window.__forestTest.testState()!.plants);
  await expect.poll(async () => (await plants()).length).toBe(1);
  const [plant] = await plants();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/plant-from-planting-place.png" });
  const { x, z } = plant!.position;
  await page.evaluate(
    ([x, z]) => window.__forestTest.testPose({ x: x!, z: z! }, 1),
    [x - Math.sin(1) * 2.4, z - Math.cos(1) * 2.4],
  );
  for (const part of [0, 0.33, 0.66, 1]) {
    await page.evaluate(
      (elapsed) => (window.__forestTest.testSim()!.state.elapsed = elapsed),
      plant!.plantedAt + part * PLANT_GROWTH_SECONDS,
    );
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/plant-${part * 100}.png` });
  }
  const treeHp = () =>
    page.evaluate(
      (id) => window.__forestTest.testState()!.treeHp[id],
      plant!.id,
    );
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await expect.poll(treeHp, { timeout: 20000 }).toBe(0);
  await page.mouse.up();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/plant-felled.png" });
  expect(errors).toEqual([]);
});
test("sprinting drains stamina and rest restores it", async ({ page }) => {
  test.setTimeout(90000);
  const state = createState(18321);
  state.nextHuntAt = 9999;
  await continueFrom(page, state);
  await page.keyboard.down("ShiftLeft");
  await page.keyboard.down("KeyW");
  await expect
    .poll(async () => (await playerOf(page)).stamina, { timeout: 15000 })
    .toBeLessThan(80);
  await page.keyboard.up("KeyW");
  await page.keyboard.up("ShiftLeft");
  await expect
    .poll(async () => (await playerOf(page)).stamina, { timeout: 15000 })
    .toBeGreaterThan(90);
});
test("browser survival loop, keyboard, camera, wood, fire, save, resume", async ({
  page,
}) => {
  test.setTimeout(120000);
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    const original = AudioBufferSourceNode.prototype.start;
    Object.defineProperty(window, "__hitSounds", { value: 0, writable: true });
    AudioBufferSourceNode.prototype.start = function (
      ...args: Parameters<AudioBufferSourceNode["start"]>
    ) {
      if (
        this.buffer?.duration &&
        Math.abs(this.buffer.duration - 0.26) < 0.015
      )
        Reflect.set(
          window,
          "__hitSounds",
          Number(Reflect.get(window, "__hitSounds")) + 1,
        );
      return original.apply(this, args);
    };
  });
  const audioFiles = new Set<string>();
  page.on("response", (response) => {
    if (response.ok() && response.url().includes("/audio/"))
      audioFiles.add(response.url().split("/").at(-1)!);
  });
  await page.goto("/?test=1");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 30000 });
  await expect(
    page.getByRole("button", { name: "Naujas žaidimas", exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/menu.png" });
  await page
    .getByRole("button", { name: "Naujas žaidimas", exact: true })
    .click();
  await expect(page.locator("#hud")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#day")).toHaveText("1");
  await expect
    .poll(() => audioFiles.size, { timeout: 15000 })
    .toBe(AUDIO_FILES.length);
  await expect(page.locator("#fuel")).toHaveText("UŽGESĘS");
  const initialPose = await page.evaluate(
    () => window.__forestTest.testState()!.player,
  );
  const arrow = page.locator("#compass-arrow");
  // Camp is west of (12,0). Facing south it is on the right, facing
  // north it is on the left. Facing west/east it is ahead/behind.
  const cases = [
    { yaw: 0, a: 0, b: 1, label: "P" },
    { yaw: Math.PI, a: 0, b: -1, label: "Š" },
    { yaw: -Math.PI / 2, a: 1, b: 0, label: "V" },
    { yaw: Math.PI / 2, a: -1, b: 0, label: "R" },
  ];
  for (const pose of cases) {
    await page.evaluate(
      (yaw) => window.__forestTest.testPose({ x: 12, z: 0 }, yaw),
      pose.yaw,
    );
    await expect(page.locator("#compass-label")).toHaveText(pose.label);
    await expect
      .poll(() =>
        arrow.evaluate((el) => {
          const m = new DOMMatrix(getComputedStyle(el).transform);
          // Adding 0 turns -0 into 0, which toEqual would tell apart.
          return [Math.round(m.a) + 0, Math.round(m.b) + 0];
        }),
      )
      .toEqual([pose.a, pose.b]);
    await expect(page.locator("#camp-distance")).toContainText("12 m");
  }
  await page.evaluate(
    ({ position, yaw }) => window.__forestTest.testPose(position, yaw),
    initialPose,
  );
  const initial = initialPose.position;
  await page.keyboard.down("KeyW");
  try {
    await expect
      .poll(
        async () => {
          const moved = await page.evaluate(
            () => window.__forestTest.testState()!.player.position,
          );
          return Math.hypot(initial.x - moved.x, initial.z - moved.z);
        },
        { timeout: 15000 },
      )
      .toBeGreaterThan(0.1);
  } finally {
    await page.keyboard.up("KeyW");
  }
  await page.keyboard.press("KeyC");
  await expect
    .poll(() =>
      page.evaluate(() => window.__forestTest.testState()!.player.thirdPerson),
    )
    .toBe(true);
  await page.screenshot({ path: "test-results/third-person.png" });
  console.log(
    "Render stats: " +
      JSON.stringify(
        await page.evaluate(() => window.__forestTest.testRenderStats()),
      ),
  );
  await page.keyboard.press("KeyC");
  await page.keyboard.down("ShiftLeft");
  await page.keyboard.down("KeyW");
  try {
    const times = await page.evaluate(async () => {
      const dt: number[] = [];
      let last = performance.now();
      for (let i = 0; i < 120; i++) {
        const t = await new Promise<number>((r) => requestAnimationFrame(r));
        dt.push(t - last);
        last = t;
      }
      dt.sort((a, b) => a - b);
      return {
        medianMs: dt[60],
        p95Ms: dt[113],
        ...window.__forestTest.testRenderStats(),
      };
    });
    console.log("Moving frame stats: " + JSON.stringify(times));
  } finally {
    await page.keyboard.up("KeyW");
    await page.keyboard.up("ShiftLeft");
  }
  await page.evaluate(() => {
    const t = window.__forestTest.testTarget("tree");
    if (t) window.__forestTest.testAim(t);
  });
  await expect(page.locator("#target")).toContainText("Medis");
  for (let i = 0; i < 15; i++) {
    await page
      .locator("#forest-canvas")
      .click({ position: { x: 400, y: 300 } });
    if (i === 0) {
      await expect
        .poll(
          () =>
            page.evaluate(() =>
              Math.abs(window.__forestTest.testToolPose()?.x ?? 0),
            ),
          { intervals: [30, 40, 60], timeout: 1500 },
        )
        .toBeGreaterThan(0.1);
    }
    await page.evaluate(() => window.__forestTest.testTick(0.51));
  }
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__forestTest.testState()!.drops.filter((d) => d.kind === "log")
            .length,
      ),
    )
    .toBe(3);
  await page.evaluate(() => {
    const t = window.__forestTest.testTarget("resource");
    if (t) window.__forestTest.testAim(t);
  });
  await page.keyboard.press("KeyE");
  await expect
    .poll(() =>
      page.evaluate(() => window.__forestTest.testState()!.player.inventory),
    )
    .toContain("log");
  await page.evaluate(() => {
    const t = window.__forestTest.testTarget("fire");
    if (t) window.__forestTest.testAim(t);
  });
  await page.keyboard.press("KeyQ");
  await expect
    .poll(() => page.evaluate(() => window.__forestTest.testState()!.fuel))
    .toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/campfire.png" });
  await expect
    .poll(() => page.evaluate(() => Number(Reflect.get(window, "__hitSounds"))))
    .toBeGreaterThan(0);
  const seed = await page.evaluate(() => window.__forestTest.testState()!.seed);
  await page.keyboard.press("KeyP");
  await expect(page.locator("#pause-menu")).toBeVisible();
  const elapsed = await page.evaluate(
    () => window.__forestTest.testState()!.elapsed,
  );
  await page.waitForTimeout(250);
  expect(
    await page.evaluate(() => window.__forestTest.testState()!.elapsed),
  ).toBe(elapsed);
  await page.reload();
  await expect(page.locator("#loading")).toBeHidden({ timeout: 30000 });
  await page.getByRole("button", { name: "Tęsti žaidimą" }).click();
  await expect(page.locator("#hud")).toBeVisible({ timeout: 30000 });
  expect(await page.evaluate(() => window.__forestTest.testState()!.seed)).toBe(
    seed,
  );
  expect(
    await page.evaluate(() => window.__forestTest.testState()!.elapsed),
  ).toBeGreaterThanOrEqual(elapsed);
  await page.evaluate(
    (seconds) => window.__forestTest.testTick(seconds),
    DAYLIGHT_SECONDS + 60,
  );
  await expect(page.locator("#phase")).toHaveText("Naktis");
  await page.screenshot({ path: "test-results/night.png" });
  expect(errors).toEqual([]);
});
test("full bag recovery and visible chest contents through keyboard controls", async ({
  page,
}) => {
  test.setTimeout(150000);
  let seed = 1;
  while (
    generateWorld(seed).chests[0]?.loot.kind !== "upgrade" ||
    (generateWorld(seed).chests[0]?.loot.kind === "upgrade" &&
      (generateWorld(seed).chests[0]!.loot as { level: number }).level < 2)
  )
    seed++;
  const state = createState(seed);
  state.player.inventory = ["coal", "gas", "coal", "gas", "coal"];
  state.drops.push({ id: "D99", kind: "log", position: { x: 1.6, z: 5 } });
  state.nextId = 100;
  await continueFrom(page, state);
  await expect(page.locator("#bag-count")).toHaveText("5 / 5", {
    timeout: 30000,
  });
  await page.keyboard.press("KeyR");
  await expect(page.locator("#selected-item")).toContainText("Degalai");
  await page.keyboard.press("KeyG");
  await expect(page.locator("#bag-count")).toHaveText("4 / 5");
  await page.keyboard.press("KeyQ");
  await expect
    .poll(() => page.evaluate(() => window.__forestTest.testState()!.fuel))
    .toBeGreaterThan(0);
  await expect(page.locator("#bag-count")).toHaveText("3 / 5");
  await page.evaluate(() => {
    const state = window.__forestTest.testState()!;
    const r = state.drops.find((d) => d.id === "D99")!;
    window.__forestTest.testAim({ kind: "resource", resource: r });
  });
  await expect(page.locator("#target")).toContainText("Malka");
  await page.keyboard.press("KeyE");
  await expect(page.locator("#bag-count")).toHaveText("4 / 5");
  await page.evaluate(() => window.__forestTest.testAim({ kind: "fire" }));
  await page.keyboard.press("KeyQ");
  await expect
    .poll(() => page.evaluate(() => window.__forestTest.testState()!.fuel))
    .toBeGreaterThan(0);
  await page.evaluate(() => {
    const t = window.__forestTest.testTarget("chest")!;
    window.__forestTest.testAim(t);
  });
  await expect(page.locator("#target")).toContainText(/skryni/i);
  await page.keyboard.press("KeyE");
  await expect(page.locator("#loot-preview")).toBeVisible();
  const loot = generateWorld(seed).chests[0]!.loot;
  if (loot.kind !== "upgrade") throw Error("Fixture should contain an upgrade");
  await expect(page.locator("#loot-preview")).toContainText(String(loot.level));
  await expect
    .poll(() => page.evaluate(() => window.__forestTest.testLootKinds()))
    .toContain(loot.tool);
  await page.screenshot({ path: "test-results/chest-loot.png" });
  await page.keyboard.press("KeyE");
  await expect
    .poll(() =>
      page.evaluate(
        (tool) => window.__forestTest.testState()!.player[tool],
        loot.tool,
      ),
    )
    .toBe(loot.level);
  await expect(page.locator("#loot-preview")).toBeHidden();
  await page.keyboard.press("KeyK");
  await expect(page.locator("#quality")).toContainText("Greita");
  await page.keyboard.press("KeyK");
  await expect(page.locator("#quality")).toContainText(/Auk/i);
  await page.keyboard.press("KeyK");
  await expect(page.locator("#quality")).toContainText("Auto");
  const frameStats = await page.evaluate(async () => {
    const times: number[] = [];
    let last = performance.now();
    for (let i = 0; i < 60; i++) {
      const now = await new Promise<number>((r) => requestAnimationFrame(r));
      times.push(now - last);
      last = now;
    }
    times.sort((a, b) => a - b);
    return {
      medianMs: times[30],
      p95Ms: times[56],
      ...window.__forestTest.testRenderStats(),
    };
  });
  console.log("Frame stats: " + JSON.stringify(frameStats));
});
/** Length of whoosh.mp3. No other sound is this long. */
const WHOOSH_SECONDS = 0.45;
test("ordinary entry point captures pointer and swings with real mouse", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.addInitScript((whooshSeconds) => {
    const original = AudioBufferSourceNode.prototype.start;
    Object.defineProperty(window, "__swings", { value: 0, writable: true });
    AudioBufferSourceNode.prototype.start = function (
      ...args: Parameters<AudioBufferSourceNode["start"]>
    ) {
      if (
        this.buffer?.duration &&
        Math.abs(this.buffer.duration - whooshSeconds) < 0.03
      )
        Reflect.set(
          window,
          "__swings",
          Number(Reflect.get(window, "__swings")) + 1,
        );
      return original.apply(this, args);
    };
  }, WHOOSH_SECONDS);
  await page.goto("/");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 60000 });
  await page.locator("#new-game").click();
  await expect(page.locator("#hud")).toBeVisible({ timeout: 30000 });
  if (!(await page.evaluate(() => !!document.pointerLockElement)))
    await page
      .locator("#forest-canvas")
      .click({ position: { x: 350, y: 230 } });
  await expect
    .poll(() => page.evaluate(() => document.pointerLockElement?.id), {
      timeout: 8000,
    })
    .toBe("forest-canvas");
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => Number(Reflect.get(window, "__swings"))))
    .toBeGreaterThan(0);
  await page.keyboard.press("KeyP");
  await expect(page.locator("#pause-menu")).toBeVisible();
});
