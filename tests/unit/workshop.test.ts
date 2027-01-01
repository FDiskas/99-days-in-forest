import { describe, expect, test } from "bun:test";
import { RECIPES, TABLE_LOGS } from "../../src/domain/constants";
import { distance, towards } from "../../src/domain/math";
import { capacity, createState } from "../../src/domain/rules";
import {
  fenceLine,
  GRINDER,
  isInside,
  RECIPE_KINDS,
  TABLE,
} from "../../src/domain/structures";
import { Simulation } from "../../src/domain/simulation";
import type { State, StructureKind } from "../../src/domain/types";
import { itemsOf } from "../../src/domain/workshop";
/** Free ground: no tree stands between 7 and 11 metres from the fire. */
const CLEARING = { x: -8.6, z: 0 };
function camp(changes: Partial<State> = {}) {
  const state = createState(42);
  state.nextHuntAt = Infinity;
  state.enemies = [];
  Object.assign(state, changes);
  const sim = new Simulation(42, state);
  state.player.position = towards(TABLE.position, TABLE.yaw, 1.5);
  state.player.yaw = TABLE.yaw + Math.PI;
  return { sim, state, player: state.player };
}
const withTable = (changes: Partial<State> = {}) =>
  camp({ tableLogs: TABLE_LOGS, ...changes });
/** A player with one kit who looks along the edge of the clearing. */
function builder(kind: StructureKind) {
  const game = withTable();
  game.player.kits[kind] = 1;
  game.player.position = { ...CLEARING };
  game.player.yaw = 0;
  return game;
}
describe("the blueprint", () => {
  test("every log counts and the last one builds the table and the saw", () => {
    const { sim, state, player } = camp();
    expect(sim.target()).toEqual({ kind: "table" });
    for (let i = 0; i < TABLE_LOGS; i++) {
      expect(state.tableLogs).toBe(i);
      player.inventory = ["coal", "log"];
      sim.interact();
    }
    expect(state.tableLogs).toBe(TABLE_LOGS);
    expect(player.inventory).toEqual(["coal"]);
    player.position = towards(GRINDER.position, GRINDER.yaw, 1);
    expect(sim.target()).toEqual({ kind: "grinder" });
  });
  test("nothing but logs fits", () => {
    const { sim, state, player } = camp();
    player.inventory = ["coal", "gas", "seed"];
    expect(sim.workshop.supplyTable(player)).toBe(false);
    expect(state.tableLogs).toBe(0);
    expect(player.inventory).toHaveLength(3);
  });
  test("the saw and the recipes wait for the table", () => {
    const { sim, state, player } = camp({ planks: 99 });
    player.inventory = ["log"];
    expect(sim.workshop.saw(player)).toBe(false);
    expect(sim.workshop.craft("fence", player)).toBe(false);
    expect(player.inventory).toEqual(["log"]);
    expect(state.planks).toBe(99);
  });
});
describe("crafting", () => {
  test("one log gives two planks", () => {
    const { sim, state, player } = withTable();
    player.inventory = ["log", "log"];
    sim.interact({ kind: "grinder" });
    expect(state.planks).toBe(2);
    expect(player.inventory).toEqual(["log"]);
  });
  test("the recipes keep their decided costs", () => {
    expect(RECIPES).toEqual({
      fence: { planks: 12, coal: 0 },
      torch: { planks: 2, coal: 1 },
      tower: { planks: 24, coal: 0 },
      gate: { planks: 16, coal: 0 },
      trap: { planks: 4, bone: 2 },
      bell: { planks: 8, part: 1 },
      coat: { planks: 0, pelt: 4 },
      javelins: { planks: 2, bone: 1 },
      armor: { planks: 0, pelt: 4, bone: 1 },
      pouch: { planks: 0, pelt: 4 },
      boots: { planks: 0, pelt: 3 },
    });
  });
  test("the things for every recipe fit into the first bag", () => {
    const { player } = withTable();
    for (const kind of RECIPE_KINDS) {
      const things = itemsOf(kind).reduce((sum, [, count]) => sum + count, 0);
      expect(things).toBeLessThanOrEqual(capacity(player));
    }
  });
  test.each(["fence", "torch", "tower", "gate"] as const)(
    "%s takes exactly its materials",
    (kind) => {
      const { planks } = RECIPES[kind];
      const { sim, state, player } = withTable({ planks });
      player.inventory = ["log", "coal"];
      expect(sim.workshop.craft(kind, player)).toBe(true);
      expect(state.planks).toBe(0);
      expect(player.kits[kind]).toBe(1);
      expect(player.inventory).toEqual(
        kind === "torch" ? ["log"] : ["log", "coal"],
      );
    },
  );
  test("a missing plank or coal changes nothing", () => {
    const { sim, state, player } = withTable({ planks: 11 });
    expect(sim.workshop.craft("fence", player)).toBe(false);
    expect(sim.workshop.craft("torch", player)).toBe(false);
    expect(state.planks).toBe(11);
    expect(Object.values(player.kits)).toEqual([0, 0, 0, 0, 0, 0]);
  });
  test("nobody crafts far from the table", () => {
    const { sim, player } = withTable({ planks: 99 });
    player.position = { x: 40, z: 0 };
    expect(sim.workshop.craft("fence", player)).toBe(false);
  });
});
describe("building", () => {
  test.each(["fence", "torch", "tower", "gate"] as const)(
    "%s stands in front of the player and uses the kit",
    (kind) => {
      const { sim, state, player } = builder(kind);
      expect(sim.workshop.build(kind, player)).toBe(true);
      expect(state.structures.map((s) => s.kind)).toEqual([kind]);
      expect(state.structures[0]!.position.x).toBeCloseTo(CLEARING.x, 1);
      expect(state.structures[0]!.position.z).toBeGreaterThan(1);
      expect(player.kits[kind]).toBe(0);
      expect(sim.workshop.build(kind, player)).toBe(false);
    },
  );
  test("the same place cannot be used twice", () => {
    const { sim, player } = builder("tower");
    player.kits.tower = 2;
    sim.workshop.build("tower", player);
    expect(sim.workshop.build("tower", player)).toBe(false);
    expect(player.kits.tower).toBe(1);
  });
  test("camp, trees and people stay free", () => {
    const { sim, player } = builder("fence");
    player.position = { x: 0, z: 3 };
    expect(sim.workshop.preview("fence", player).problem).toContain("laužo");
    const { position } = sim.world.trees[0]!;
    player.position = { x: position.x, z: position.z - 2.4 };
    expect(sim.workshop.preview("fence", player).problem).toContain("medis");
  });
  test("the next fence joins the end of the last one", () => {
    const { sim, state, player } = builder("fence");
    player.kits.fence = 2;
    sim.workshop.build("fence", player);
    player.position = { x: CLEARING.x - 2.7, z: 0.4 };
    expect(sim.workshop.build("fence", player)).toBe(true);
    const [first, second] = state.structures.map(fenceLine);
    const ends = [first!.a, first!.b].flatMap((one) =>
      [second!.a, second!.b].map((two) =>
        Math.hypot(one.x - two.x, one.z - two.z),
      ),
    );
    expect(Math.min(...ends)).toBeCloseTo(0, 5);
  });
  test("a dismantled structure is a kit again", () => {
    const { sim, state, player } = builder("fence");
    sim.workshop.build("fence", player);
    const [structure] = state.structures;
    expect(sim.target()).toEqual({ kind: "structure", structure: structure! });
    expect(sim.workshop.dismantle(structure!, player)).toBe(true);
    expect(sim.workshop.dismantle(structure!, player)).toBe(false);
    expect(state.structures).toEqual([]);
    expect(player.kits.fence).toBe(1);
  });
  test("nobody takes a tower away from under a player", () => {
    const { sim, state, player } = builder("tower");
    sim.workshop.build("tower", player);
    const [tower] = state.structures;
    sim.move({ ...tower!.position, altitude: 4 });
    expect(sim.workshop.dismantle(tower!, player)).toBe(false);
    expect(state.structures).toHaveLength(1);
  });
});
describe("crates", () => {
  test.each(["fence", "torch", "tower", "gate"] as const)(
    "%s goes to the ground and comes back whole",
    (kind) => {
      const { sim, state, player } = builder(kind);
      expect(sim.workshop.drop(kind, player)).toBe(true);
      expect(player.kits[kind]).toBe(0);
      const [crate] = state.crates;
      expect(crate!.kind).toBe(kind);
      expect(sim.target()).toEqual({ kind: "crate", crate: crate! });
      sim.interact();
      expect(state.crates).toEqual([]);
      expect(player.kits[kind]).toBe(1);
    },
  );
  test("only one kit leaves the hand, and nothing without a kit", () => {
    const { sim, state, player } = builder("fence");
    player.kits.fence = 2;
    sim.workshop.drop("fence", player);
    expect(player.kits.fence).toBe(1);
    expect(sim.workshop.drop("gate", player)).toBe(false);
    expect(state.crates).toHaveLength(1);
  });
  test("the bag stays as it is, also when it is full", () => {
    const { sim, state, player } = builder("gate");
    player.inventory = ["log", "log", "log", "log", "log"];
    sim.workshop.drop("gate", player);
    sim.workshop.pickUp(state.crates[0]!, player);
    expect(player.inventory).toHaveLength(5);
    expect(player.kits.gate).toBe(1);
  });
  test("nobody takes the same crate twice", () => {
    const { sim, state, player } = builder("torch");
    sim.workshop.drop("torch", player);
    const [crate] = state.crates;
    expect(sim.workshop.pickUp(crate!, player)).toBe(true);
    expect(sim.workshop.pickUp(crate!, player)).toBe(false);
    expect(player.kits.torch).toBe(1);
  });
  test("crates from one place do not lie inside each other", () => {
    const { sim, state, player } = builder("fence");
    player.kits.fence = 6;
    for (let i = 0; i < 6; i++) sim.workshop.drop("fence", player);
    const spots = state.crates.map(({ position }) => position);
    const gaps = spots.flatMap((one, i) =>
      spots.slice(i + 1).map((other) => distance(one, other)),
    );
    expect(Math.min(...gaps)).toBeGreaterThan(0.85);
  });
  test("a crate does not land inside the table", () => {
    const { sim, state, player } = withTable();
    player.kits.gate = 1;
    sim.workshop.drop("gate", player);
    expect(isInside(TABLE, state.crates[0]!.position, 0.3)).toBe(false);
  });
  test("a crate stays on the player's side of a fence", () => {
    const { sim, state, player } = builder("fence");
    player.kits.fence = 2;
    sim.workshop.build("fence", player);
    const fence = state.structures[0]!.position;
    player.position = { x: fence.x, z: fence.z - 0.6 };
    sim.workshop.drop("fence", player);
    expect(state.crates[0]!.position.z).toBeLessThan(fence.z - 0.4);
  });
});
