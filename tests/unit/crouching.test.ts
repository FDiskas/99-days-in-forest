import { describe, expect, test } from "bun:test";
import { CONFIG } from "../../src/config";
import { CROUCH_SPEED, PLAYER_SPEED } from "../../src/domain/constants";
import { smells, spawnEnemy } from "../../src/domain/enemies";
import { Simulation } from "../../src/domain/simulation";
import type { EnemyKind } from "../../src/domain/types";
const TICK = 1 / 60;
/** One enemy that looks at the player from a distance. */
function meeting(kind: EnemyKind, metres: number, isCrouching: boolean) {
  const sim = new Simulation(18321);
  const { state } = sim;
  state.enemies = [];
  state.nextHuntAt = Infinity;
  state.player.position = { x: 60, z: 0 };
  state.player.isCrouching = isCrouching;
  const enemy = spawnEnemy(state, {
    kind,
    level: 1,
    position: { x: 60, z: metres },
  });
  enemy.heading = Math.PI;
  return { sim, enemy };
}
/** Changes the attention of the enemy after a short time. */
function modeAfterMeeting(...meet: Parameters<typeof meeting>) {
  const { sim, enemy } = meeting(...meet);
  sim.step(TICK);
  return enemy.mode;
}
describe("a crouching player", () => {
  const { enemySightByDay, crouchNoticeShare, predatorSmell } = CONFIG.senses;
  const nearSight = enemySightByDay * crouchNoticeShare;
  const nearSmell = predatorSmell * crouchNoticeShare;
  test("walks slowly", () => {
    const { sim } = meeting("human", 90, true);
    expect(sim.paceMovement(false, TICK)).toBe(CROUCH_SPEED);
    expect(CROUCH_SPEED).toBeLessThan(PLAYER_SPEED);
  });
  test("stands up to sprint", () => {
    const { sim } = meeting("human", 90, true);
    expect(sim.paceMovement(true, TICK)).toBeGreaterThan(PLAYER_SPEED);
    expect(sim.state.player.isCrouching).toBe(false);
  });
  test("is seen only from half of the distance", () => {
    expect(modeAfterMeeting("human", nearSight + 4, false)).toBe("attack");
    expect(modeAfterMeeting("human", nearSight + 4, true)).not.toBe("attack");
    expect(modeAfterMeeting("human", nearSight - 4, true)).toBe("attack");
  });
  test("is smelled only from half of the distance", () => {
    const isSmelled = (metres: number, isCrouching: boolean) => {
      const { sim, enemy } = meeting("wolf", metres, isCrouching);
      return smells(enemy, sim.state);
    };
    expect(isSmelled(nearSmell + 5, false)).toBe(true);
    expect(isSmelled(nearSmell + 5, true)).toBe(false);
    expect(isSmelled(nearSmell - 5, true)).toBe(true);
  });
  test("does not get rid of an enemy that already attacks nearby", () => {
    const { sim, enemy } = meeting("human", 8, false);
    sim.step(TICK);
    sim.state.player.isCrouching = true;
    sim.step(TICK);
    expect(enemy.mode).toBe("attack");
  });
});
