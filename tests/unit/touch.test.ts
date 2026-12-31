import { describe, expect, test } from "bun:test";
import { nameKeys, nameTouchButtons } from "../../src/control-names";
import { MAX_FUEL } from "../../src/domain/constants";
import { createState } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import { STANDING, STICK_RADIUS, steeringFrom } from "../../src/touch/stick";
import { touchActions } from "../../src/touch/touch-actions";
const SEED = 18321;
/** A quiet place without trees or things in reach of the player. */
const EMPTY_PLACE = { x: 9, z: 9 };
function playerAt(
  position: { x: number; z: number },
  changes: Partial<Simulation["state"]["player"]> = {},
) {
  const state = createState(SEED);
  Object.assign(state.player, { position, ...changes });
  const sim = new Simulation(SEED, state);
  // Only the camp stays, so that nothing random gets into the way.
  sim.world.resources.length = sim.world.chests.length = 0;
  sim.world.trees.length = 0;
  return sim;
}
describe("stick", () => {
  test("a thumb that trembles does not walk", () => {
    expect(steeringFrom(0, 0)).toEqual(STANDING);
    expect(steeringFrom(4, -4)).toEqual(STANDING);
  });
  test("up is forward and right is right", () => {
    expect(steeringFrom(0, -STICK_RADIUS).forward).toBeCloseTo(1);
    expect(steeringFrom(STICK_RADIUS, 0).right).toBeCloseTo(1);
  });
  test("a diagonal is not faster", () => {
    const { right, forward } = steeringFrom(200, -200);
    expect(Math.hypot(right, forward)).toBeCloseTo(1);
  });
  test("half a push is slower", () => {
    const { forward } = steeringFrom(0, -STICK_RADIUS / 2);
    expect(forward).toBeGreaterThan(0.2);
    expect(forward).toBeLessThan(0.6);
  });
  test("only a thumb outside the ring sprints", () => {
    expect(steeringFrom(0, -STICK_RADIUS).wantsSprint).toBe(false);
    expect(steeringFrom(0, -STICK_RADIUS * 1.4).wantsSprint).toBe(true);
  });
});
describe("names of the controls", () => {
  const LABEL = "{click} · Pastatyti: Vartai · {drop} · Išmesti";
  test("a keyboard player reads the keys", () => {
    expect(nameKeys(LABEL)).toBe("Pelė · Pastatyti: Vartai · G · Išmesti");
    expect(nameKeys("Spausk {interact}.")).toBe("Spausk E.");
  });
  test("prompts that a button already shows disappear on a phone", () => {
    expect(nameTouchButtons(LABEL)).toBe("Pastatyti: Vartai");
    expect(nameTouchButtons("{interact} · Paimti Malka")).toBe("Paimti Malka");
    expect(nameTouchButtons("Medis · 45/45 HP · {click}")).toBe(
      "Medis · 45/45 HP",
    );
  });
  test("a tower still explains how to climb", () => {
    expect(nameTouchButtons("{dismantle} · Išardyti: Bokštas · {climb}")).toBe(
      "Išardyti: Bokštas · Prie kopėčių eik pirmyn – lipsi",
    );
  });
  test("unknown words in braces stay, for example in a player name", () => {
    expect(nameKeys("{ona} parkrito")).toBe("{ona} parkrito");
    expect(nameTouchButtons("{ona} parkrito")).toBe("{ona} parkrito");
  });
});
describe("touch buttons", () => {
  test("an empty place offers only the axe", () => {
    expect(touchActions(playerAt(EMPTY_PLACE))).toEqual({
      interact: null,
      feed: null,
      plant: false,
      drop: false,
      dismantle: false,
      javelins: 0,
      tool: "axe",
    });
  });
  test("the fire button shows the chosen fuel", () => {
    const bag = { inventory: ["log", "coal"] as const, selected: 1 };
    const sim = playerAt(
      { x: 0, z: 3 },
      { ...bag, inventory: [...bag.inventory] },
    );
    expect(touchActions(sim).feed).toBe("coal");
  });
  test("a full fire takes no fuel", () => {
    const sim = playerAt({ x: 0, z: 3 }, { inventory: ["log"] });
    sim.state.fuel = MAX_FUEL;
    expect(touchActions(sim).feed).toBeNull();
  });
  test("a seed can be planted only where the rules accept it", () => {
    const far = playerAt({ x: 40, z: 40 }, { inventory: ["seed"] });
    const camp = playerAt({ x: 0, z: 3 }, { inventory: ["seed"] });
    expect(touchActions(far).plant).toBe(true);
    expect(touchActions(camp).plant).toBe(false);
  });
  test("the button agrees with the rules about planting", () => {
    const sim = playerAt({ x: 40, z: 40 }, { inventory: ["seed"] });
    expect(sim.plant()).toBe(
      touchActions(playerAt({ x: 40, z: 40 }, { inventory: ["seed"] })).plant,
    );
  });
  test("things can be thrown away only from the open bag", () => {
    const inventory = () => ["log" as const];
    const withAxe = playerAt(EMPTY_PLACE, { inventory: inventory() });
    const withBag = playerAt(EMPTY_PLACE, { inventory: inventory(), slot: 3 });
    expect(touchActions(withAxe).drop).toBe(false);
    expect(touchActions(withBag).drop).toBe(true);
  });
  test("a missing spear is no tool", () => {
    const sim = playerAt(EMPTY_PLACE, { slot: 2, spear: 0 });
    expect(touchActions(sim).tool).toBeNull();
  });
  test("a fallen player has no buttons", () => {
    const sim = playerAt(
      { x: 0, z: 3 },
      {
        inventory: ["log"],
        condition: "down",
      },
    );
    expect(Object.values(touchActions(sim)).some(Boolean)).toBe(false);
  });
});
