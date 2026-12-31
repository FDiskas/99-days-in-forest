import { describe, expect, test } from "bun:test";
import { JUMP_HEIGHT } from "../../src/domain/constants";
import { Simulation } from "../../src/domain/simulation";
import type { Structure } from "../../src/domain/types";
import { Physics } from "../../src/physics";
const TICK = 1 / 60;
const AT_REST = { x: 0, z: 0 };
const START = { x: 12, z: 12 };
async function jumper(structures: Structure[] = []) {
  const sim = new Simulation(18321);
  sim.state.player.position = { ...START };
  sim.state.structures = structures;
  const physics = await Physics.init(sim);
  const { player } = sim.state;
  const play = (seconds: number, move = AT_REST) =>
    Array.from({ length: Math.round(seconds / TICK) }, () => {
      physics.step({ x: move.x * TICK, z: move.z * TICK }, TICK);
      return player.altitude;
    });
  play(0.5);
  return { physics, player, play };
}
describe("a jump", () => {
  test("reaches its height and ends on the ground", async () => {
    const { physics, play } = await jumper();
    physics.jump();
    const flight = play(1.2);
    expect(Math.max(...flight)).toBeGreaterThan(JUMP_HEIGHT * 0.9);
    expect(Math.max(...flight)).toBeLessThan(JUMP_HEIGHT * 1.15);
    expect(flight.at(-1)).toBe(0);
    expect(physics.isAirborne).toBe(false);
  });
  test("cannot start again in the air", async () => {
    const { physics, play } = await jumper();
    physics.jump();
    const first = play(0.4);
    physics.jump();
    const second = play(0.4);
    expect(Math.max(...second)).toBeLessThan(Math.max(...first) * 1.05);
  });
  test("that is asked for just before the landing still happens", async () => {
    const { physics, play } = await jumper();
    physics.jump();
    const airborne = play(1.2).filter((altitude) => altitude > 0).length;
    physics.jump();
    play((airborne - 4) * TICK);
    physics.jump();
    expect(Math.max(...play(0.6))).toBeGreaterThan(JUMP_HEIGHT * 0.9);
  });
  test("does not get over a fence", async () => {
    const position = { x: START.x, z: START.z + 1.5 };
    const { physics, player, play } = await jumper([
      { id: "B1", kind: "fence", position, yaw: 0 } as Structure,
    ]);
    for (let tries = 0; tries < 3; tries++) {
      physics.jump();
      play(1.1, { x: 0, z: 6.4 });
    }
    expect(player.position.z).toBeLessThan(position.z);
  });
});
