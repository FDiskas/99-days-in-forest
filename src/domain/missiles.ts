import { CONFIG } from "../config";
import { WORLD_RADIUS } from "./constants";
import { isGateOpen } from "./gates";
import { angleTo, bound, distance, heightAt, towards } from "./math";
import { standingPlayers } from "./players";
import { crosses } from "./segments";
import { FENCE_HEIGHT, fenceLine, isFencing } from "./structures";
import type {
  Enemy,
  EnemyKind,
  Missile,
  Obstacle,
  Player,
  State,
  Tree,
  Vec2,
} from "./types";
import type { Grid } from "./world";
const GRAVITY = 9.81;
const EYE_HEIGHT = 1.55;
const CROUCHED_EYE_HEIGHT = 1.05;
const CHEST_HEIGHT = 1.15;
const THROWER_HAND = 1.85;
/** The hand is a little in front of the body. */
const HAND_REACH = 0.5;
/** Spears drop on their way, so the hand aims a little higher than the eyes. */
const AIM_LIFT = 0.035;
type BodySize = { radius: number; height: number };
const PLAYER_SIZE: BodySize = { radius: 0.42, height: 1.8 };
const CROUCHED_HEIGHT = 1.2;
const SIZES: Record<EnemyKind, BodySize> = {
  wolf: { radius: 0.65, height: 1.05 },
  alpha: { radius: 0.75, height: 1.2 },
  bear: { radius: 1.05, height: 1.75 },
  human: { radius: 0.5, height: 1.85 },
  thrower: { radius: 0.5, height: 1.8 },
  brute: { radius: 0.7, height: 2.35 },
  chief: { radius: 0.6, height: 2.1 },
};
const TRUNK_SHARE = 0.36;
/** Above this height, in sizes of a tree, spears fly through the crown. */
const TRUNK_HEIGHT = 5;
const LARGEST_OBSTACLE = 2.7;
const OBSTACLE_HEIGHT = 2.4;
export type MissileTick = {
  state: State;
  trees: Grid<Tree>;
  obstacles: Grid<Obstacle>;
  dt: number;
  hitEnemy: (missile: Missile, enemy: Enemy) => void;
  hitPlayer: (missile: Missile, player: Player) => void;
};
const groundAt = ({ x, z }: Vec2, { seed }: Pick<State, "seed">) =>
  heightAt(x, z, seed);
/** A spear flies where the player looks. */
export function javelinOf(
  { id: throwerId, position, altitude, yaw, pitch, isCrouching }: Player,
  state: State,
): Missile {
  const { javelinSpeed, javelinDamage } = CONFIG.weapons;
  const rise = pitch + AIM_LIFT;
  const eyes = isCrouching ? CROUCHED_EYE_HEIGHT : EYE_HEIGHT;
  const level = Math.cos(rise) * javelinSpeed;
  return {
    id: "J" + state.nextId++,
    kind: "javelin",
    position: towards(position, yaw, HAND_REACH),
    height: groundAt(position, state) + altitude + eyes,
    velocity: {
      x: Math.sin(yaw) * level,
      y: Math.sin(rise) * javelinSpeed,
      z: Math.cos(yaw) * level,
    },
    damage: javelinDamage,
    throwerId,
  };
}
/** A stone comes down on the place where the player stands now. Who moves on is safe. */
export function stoneOf(
  enemy: Enemy,
  target: Player,
  { state, speed, damage }: { state: State; speed: number; damage: number },
): Missile {
  const bearing = angleTo(enemy.position, target.position);
  const position = towards(enemy.position, bearing, HAND_REACH);
  const height =
    groundAt(enemy.position, state) + enemy.altitude + THROWER_HAND;
  const goal =
    groundAt(target.position, state) + target.altitude + CHEST_HEIGHT;
  const seconds = Math.max(0.15, distance(position, target.position) / speed);
  return {
    id: "J" + state.nextId++,
    kind: "stone",
    position,
    height,
    velocity: {
      x: (target.position.x - position.x) / seconds,
      y: (goal - height) / seconds + (GRAVITY * seconds) / 2,
      z: (target.position.z - position.z) / seconds,
    },
    damage,
    throwerId: enemy.id,
  };
}
/** Moves everything that flies. The host then looks for what it hits. */
export function flyMissiles(missiles: Missile[], dt: number) {
  for (const missile of missiles) {
    const { position, velocity } = missile;
    missile.position = {
      x: position.x + velocity.x * dt,
      z: position.z + velocity.z * dt,
    };
    missile.height += velocity.y * dt - (GRAVITY * dt * dt) / 2;
    velocity.y -= GRAVITY * dt;
  }
}
const isInBody = (
  { position, height }: Missile,
  body: { position: Vec2; altitude: number },
  { size, state }: { size: BodySize; state: State },
) => {
  const feet = groundAt(body.position, state) + body.altitude;
  return (
    distance(position, body.position) <= size.radius &&
    height >= feet - 0.1 &&
    height <= feet + size.height
  );
};
const sizeOf = ({ isCrouching }: Player): BodySize => ({
  ...PLAYER_SIZE,
  height: isCrouching ? CROUCHED_HEIGHT : PLAYER_SIZE.height,
});
function hitsWood(missile: Missile, before: Vec2, tick: MissileTick) {
  const { state, trees, obstacles } = tick;
  const { position, height } = missile;
  const above = height - groundAt(position, state);
  const path = { a: before, b: position };
  return (
    state.structures.some(
      (structure) =>
        isFencing(structure) &&
        above < FENCE_HEIGHT &&
        crosses(path, fenceLine(structure)) &&
        !isGateOpen(structure, state),
    ) ||
    trees
      .near(position, 1)
      .some(
        (tree) =>
          (state.treeHp[tree.id] ?? tree.hp) > 0 &&
          above < tree.scale * TRUNK_HEIGHT &&
          distance(tree.position, position) < tree.scale * TRUNK_SHARE,
      ) ||
    (above < OBSTACLE_HEIGHT &&
      obstacles
        .near(position, LARGEST_OBSTACLE)
        .some((solid) => distance(solid.position, position) < solid.radius))
  );
}
/** Tells whether the missile has hit somebody, and deals with the blow. */
function hitsBody(missile: Missile, tick: MissileTick) {
  const { state } = tick;
  if (missile.kind === "javelin") {
    const enemy = state.enemies.find(
      (foe) =>
        foe.hp > 0 && isInBody(missile, foe, { size: SIZES[foe.kind], state }),
    );
    if (enemy) tick.hitEnemy(missile, enemy);
    return !!enemy;
  }
  const player = standingPlayers(state).find((one) =>
    isInBody(missile, one, { size: sizeOf(one), state }),
  );
  if (player) tick.hitPlayer(missile, player);
  return !!player;
}
/** A spear that hit nobody lies on the ground for the next throw. */
function lieDown({ kind }: Missile, place: Vec2, state: State) {
  if (kind !== "javelin") return;
  state.drops.push({
    id: "D" + state.nextId++,
    position: bound(place, WORLD_RADIUS - 2),
    kind: "javelin",
  });
}
export function updateMissiles(tick: MissileTick) {
  const { state, dt } = tick;
  if (!state.missiles.length) return;
  const before = state.missiles.map(({ position }) => position);
  flyMissiles(state.missiles, dt);
  state.missiles = state.missiles.filter((missile, i) => {
    if (hitsBody(missile, tick)) return false;
    if (hitsWood(missile, before[i]!, tick)) {
      lieDown(missile, before[i]!, state);
      return false;
    }
    if (missile.height > groundAt(missile.position, state)) return true;
    lieDown(missile, missile.position, state);
    return false;
  });
}
