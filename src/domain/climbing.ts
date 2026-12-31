import { CONFIG } from "../config";
import { distance, towards } from "./math";
import {
  insideOut,
  isInside,
  ladderFoot,
  TOWER_HALF,
  TOWER_HEIGHT,
  towerBox,
} from "./structures";
import type { Enemy, State, Structure, Vec2 } from "./types";
/** Anybody above the ground. */
type Climber = { position: Vec2; altitude: number };
/** Blows do not reach further up or down than this. */
const REACH_UP = 1.8;
const LADDER_MARGIN = 0.9;
const LADDER_HALF = 0.8;
const DESCENT_SPEED = 3;
const LADDER_REACH = 0.6;
/** Feet stay this far from the edge of the platform. */
const EDGE = 0.35;
export const isSameLevel = (a: Climber, b: Climber) =>
  Math.abs(a.altitude - b.altitude) < REACH_UP;
/** The tower whose ladder or platform carries this body. */
export const towerUnder = (
  { position, altitude }: Climber,
  { structures }: Pick<State, "structures">,
): Structure | undefined =>
  altitude > 0
    ? structures.find(
        (structure) =>
          structure.kind === "tower" &&
          isInside(towerBox(structure), position, LADDER_MARGIN),
      )
    : undefined;
export const isOnTop = ({ altitude }: Climber) => altitude >= TOWER_HEIGHT;
export const isOnLadder = (climber: Climber) =>
  climber.altitude > 0 && !isOnTop(climber);
/** Tells a player on a ladder from one who jumps next to a tower or stands on it. */
export function isAtLadder(
  climber: Climber,
  state: Pick<State, "structures">,
): boolean {
  const tower = towerUnder(climber, state);
  if (!tower) return false;
  const { across, along } = insideOut(tower, climber.position);
  return along > TOWER_HALF && Math.abs(across) < LADDER_HALF;
}
/** Wild people climb one after another. */
export function startClimb(enemy: Enemy, tower: Structure, state: State) {
  const isBusy = state.enemies.some(
    (other) =>
      other.hp > 0 && isOnLadder(other) && towerUnder(other, state) === tower,
  );
  if (isBusy || distance(enemy.position, ladderFoot(tower)) > LADDER_REACH)
    return;
  climbUp(enemy, tower, 0.01);
}
export function climbUp(enemy: Enemy, tower: Structure, dt: number) {
  enemy.heading = tower.yaw + Math.PI;
  enemy.altitude += CONFIG.enemyClimbSpeed * dt;
  enemy.position = ladderFoot(tower);
  if (!isOnTop(enemy)) return;
  enemy.altitude = TOWER_HEIGHT;
  enemy.position = towards(tower.position, tower.yaw, TOWER_HALF - EDGE);
}
/** Climbs down, or falls when the tower is gone. */
export function descend(
  enemy: Enemy,
  tower: Structure | undefined,
  dt: number,
) {
  if (tower) enemy.position = ladderFoot(tower);
  enemy.altitude = Math.max(0, enemy.altitude - DESCENT_SPEED * dt);
}
export function keepOnPlatform(tower: Structure, position: Vec2): Vec2 {
  const limit = TOWER_HALF - EDGE;
  const clampToEdge = (value: number) =>
    Math.max(-limit, Math.min(limit, value));
  const { across, along } = insideOut(tower, position);
  return towards(
    towards(tower.position, tower.yaw + Math.PI / 2, clampToEdge(across)),
    tower.yaw,
    clampToEdge(along),
  );
}
