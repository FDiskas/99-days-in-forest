import { describe, expect, test } from "bun:test";
import { CONFIG } from "../../src/config";
import { spawnEnemy } from "../../src/domain/enemies";
import { createState } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import type { EnemyKind, Structure } from "../../src/domain/types";
const TICK = 1 / 60;
const { trapDamage, trapBites, bellPauseSeconds } = CONFIG.structures;
function site(structure: Omit<Structure, "id" | "yaw">) {
  const state = createState(42);
  state.nextHuntAt = Infinity;
  state.structures = [{ id: "S1", yaw: 0, ...structure }];
  const sim = new Simulation(42, state);
  state.player.position = { x: 0, z: 3 };
  const place = (kind: EnemyKind, z = structure.position.z) =>
    spawnEnemy(state, {
      kind,
      level: 1,
      position: { x: structure.position.x, z },
    });
  return { sim, state, place };
}
const PLACE = { x: 40, z: 0 };
describe("a spike trap", () => {
  test("bites once and lets the enemy leave", () => {
    const { sim, state, place } = site({ kind: "trap", position: PLACE });
    const brute = place("brute");
    const { hp } = brute;
    for (let i = 0; i < 30; i++) sim.step(TICK);
    expect(brute.hp).toBe(hp - trapDamage);
    expect(state.structures[0]!.bites).toBe(1);
  });
  test("wears out", () => {
    const { sim, state, place } = site({
      kind: "trap",
      position: PLACE,
      bites: trapBites - 1,
    });
    place("brute");
    sim.step(TICK);
    expect(state.structures).toEqual([]);
  });
  test("a kill by a trap leaves loot but is no deed of a player", () => {
    const { sim, state, place } = site({ kind: "trap", position: PLACE });
    place("wolf").hp = 5;
    sim.step(TICK);
    expect(state.drops.map(({ kind }) => kind)).toEqual(["pelt"]);
    expect(state.player.deeds.kills).toBe(0);
  });
  test("a used trap gives no new kit back", () => {
    const { sim, state } = site({
      kind: "trap",
      position: { x: 0, z: 5 },
      bites: 2,
    });
    expect(sim.workshop.dismantle(state.structures[0]!, state.player)).toBe(
      true,
    );
    expect(state.player.kits.trap).toBe(0);
  });
});
describe("an alarm bell", () => {
  const rings = (sim: Simulation) =>
    sim.takeCues().filter((cue) => cue.kind === "work" && cue.work === "bell")
      .length;
  test("rings for a hunting enemy and tells the direction", () => {
    const { sim, place } = site({ kind: "bell", position: { x: 0, z: 0 } });
    place("human", -20).mode = "raid";
    sim.step(TICK);
    expect(rings(sim)).toBe(1);
    expect(sim.events.at(-1)?.message).toContain("kryptis Š.");
  });
  test("does not ring all the time", () => {
    const { sim, state, place } = site({
      kind: "bell",
      position: { x: 0, z: 0 },
    });
    state.player.hp = 1e6;
    const raider = place("human", -20);
    raider.raid = true;
    raider.mode = "raid";
    for (let t = 0; t < bellPauseSeconds - 1; t += TICK) sim.step(TICK);
    expect(rings(sim)).toBe(1);
  });
  test("ignores animals that only roam", () => {
    const { sim, place } = site({ kind: "bell", position: { x: 200, z: 0 } });
    place("wolf", 25);
    sim.step(TICK);
    expect(rings(sim)).toBe(0);
  });
});
