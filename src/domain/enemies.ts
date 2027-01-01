import { CONFIG } from "../config";
import type { Barriers } from "./barriers";
import {
  climbUp,
  descend,
  isOnLadder,
  isOnTop,
  isSameLevel,
  keepOnPlatform,
  startClimb,
  towerUnder,
} from "./climbing";
import {
  PREDATOR_SMELL,
  PREDATOR_SPAWN_DISTANCE,
  WORLD_RADIUS,
} from "./constants";
import {
  angleDelta,
  angleTo,
  bound,
  clamp,
  distance,
  lineDistance,
  polar,
  radius,
  rng,
  towards,
} from "./math";
import {
  isExposed,
  isUp,
  noticeShare,
  preyFor,
  standingPlayers,
} from "./players";
import {
  CAMP_RING,
  dayFrom,
  enemyStats,
  fireRadius,
  isAnimal,
  isNight,
  predatorStrength,
  safeAt,
} from "./rules";
import { isFenceBetween } from "./gates";
import { stoneOf } from "./missiles";
import { ladderFoot } from "./structures";
import { sightShare } from "./weather";
import type {
  Cue,
  Enemy,
  EnemyKind,
  EnemyMode,
  EnemyCue,
  Level,
  Obstacle,
  Player,
  State,
  Structure,
  Tree,
  Vec2,
} from "./types";
import type { Grid } from "./world";
type Behavior = {
  fieldOfView: number;
  /** Largest distance in metres at which a blow still lands. */
  reach: number;
  /** Fighters keep this far from the player, so that their heads stay in view. */
  standoff: number;
  chargeSpeed: number;
  trackSpeed: number;
  windupSeconds: number;
  /** Forward speed during the wind-up. */
  lungeSpeed: number;
  /** Radians per second. */
  turnSpeed: number;
  recoverSeconds: number;
  canBeInterrupted: boolean;
};
export const BEHAVIOR: Record<EnemyKind, Behavior> = CONFIG.enemies;
const FLEE_SPEED = 9.5;
const ROAM_SPEED = 1.4;
const CIRCLE_SPEED = 3.8;
const CIRCLE_DISTANCE = 4.4;
const STAGGER_SECONDS = 0.7;
const STAGGER_GUARD_SECONDS = 2.6;
/** Animals that prowl walk this far outside the line that they never cross. */
const PROWL_MARGIN = 3;
const PROWL_SPEED = 2.6;
/** Radians around the fire to the next point of the circle. */
const PROWL_STEP = 0.35;
const RELENTLESS_DISTANCE = 12;
const CAMPFIRE_BLOCK_RADIUS = 1.7;
/** An animal turns around a trunk when it is this close in front of it. */
const TRUNK_LOOK_AHEAD = 0.9;
/** An animal must look at its prey this directly before it strikes. */
const STRIKE_ANGLE = 0.5;
/** Guards do not walk further than this from their landmark. */
const GUARD_RADIUS = 9;
/** A thrower who cannot step back throws at this distance as well. */
const CORNERED_DISTANCE = 2.6;
const BODY_ROOM = 0.45;
const LARGEST_OBSTACLE = 2.7;
/** Everything one simulation tick needs to move enemies. */
export type EnemyTick = {
  state: State;
  trees: Grid<Tree>;
  /** The walls and stones of landmarks. */
  obstacles: Grid<Obstacle>;
  barriers: Barriers;
  cues: Cue[];
  dt: number;
};
type Move = { target: Vec2; speed: number };
type EnemySpawn = {
  kind: EnemyKind;
  level: Level;
  position: Vec2;
  mode?: EnemyMode;
  raid?: boolean;
  hunter?: boolean;
  lair?: Vec2;
  hasPart?: boolean;
};
type Birth = { id: string; day: number };
export function createEnemy(spawn: EnemySpawn, { id, day }: Birth): Enemy {
  const { kind, level, position } = spawn;
  return {
    id,
    kind,
    level,
    position,
    altitude: 0,
    hp: enemyStats({ kind, level }, day).hp,
    heading: Math.atan2(-position.x, -position.z),
    mode: spawn.mode ?? "roam",
    phase: "ready",
    phaseTime: 0,
    staggerGuard: 0,
    target: { ...position },
    raid: spawn.raid ?? false,
    hunter: spawn.hunter ?? false,
    ...(spawn.lair && { lair: spawn.lair }),
    ...(spawn.hasPart && { hasPart: true }),
    wander: 0,
    deadTime: 0,
  };
}
export function spawnEnemy(state: State, spawn: EnemySpawn): Enemy {
  const id = "E" + state.nextId++;
  const enemy = createEnemy(spawn, { id, day: dayFrom(state.elapsed) });
  state.enemies.push(enemy);
  return enemy;
}
export function randomStep(state: State) {
  return rng(state.seed + state.randomCounter++ * 1009)();
}
/** Players start on the camp ring, so animals keep their distance from all of it. */
const NEAREST_LAIR = CAMP_RING + PREDATOR_SPAWN_DISTANCE;
const FARTHEST_LAIR = WORLD_RADIUS * 0.99;
export function initialEnemies(state: State) {
  const random = rng(state.seed ^ 0x2a305);
  for (let i = 0; i < 32; i++) {
    const remoteness = random();
    const depth = 0.24 + remoteness * 0.75;
    const kind: EnemyKind =
      depth > 0.78 && random() < 0.42
        ? "bear"
        : depth > 0.43 && random() < 0.42
          ? "alpha"
          : "wolf";
    const level: Level = depth > 0.7 ? 3 : depth > 0.36 ? 2 : 1;
    spawnEnemy(state, {
      kind,
      level: kind === "bear" ? 1 : level,
      position: polar(
        NEAREST_LAIR + remoteness * (FARTHEST_LAIR - NEAREST_LAIR),
        random() * Math.PI * 2,
      ),
    });
  }
}
export const isPredator = ({ kind }: Pick<Enemy, "kind">) => isAnimal(kind);
/** Every dawn the living animals get stronger, and their wounds stay in proportion. */
export function growPredators({ enemies, elapsed }: State, yesterday: number) {
  const today = dayFrom(elapsed);
  const growth = predatorStrength(today) / predatorStrength(yesterday);
  if (growth <= 1) return;
  for (const enemy of enemies)
    if (isPredator(enemy) && enemy.hp > 0)
      enemy.hp = Math.min(
        enemyStats(enemy, today).hp,
        Math.ceil(enemy.hp * growth),
      );
}
/** The line around a burning campfire that animals do not cross by themselves. */
const animalLine = (fuel: number) =>
  fuel > 0 ? fireRadius(fuel) + CONFIG.fire.animalGap : 0;
const cueSource = (enemy: Enemy) => ({
  enemyId: enemy.id,
  enemyKind: enemy.kind,
  position: { ...enemy.position },
});
export const cueFor = (
  kind: Exclude<EnemyCue["kind"], "playerHurt">,
  enemy: Enemy,
): Cue => ({ kind, ...cueSource(enemy) });
function isObstructed(enemy: Enemy, state: State, trees: Grid<Tree>) {
  const prey = preyFor(enemy, state);
  const player = prey.position;
  const isBehindFence =
    isSameLevel(enemy, prey) && isFenceBetween(state, enemy.position, player);
  // Throwers look over fences, because their stones fly over them.
  if (isBehindFence && enemy.kind !== "thrower") return true;
  const middle = {
    x: (player.x + enemy.position.x) / 2,
    z: (player.z + enemy.position.z) / 2,
  };
  return trees
    .near(middle, distance(enemy.position, player) / 2 + 2)
    .some(
      (t) =>
        (state.treeHp[t.id] ?? t.hp) > 0 &&
        lineDistance(t.position, enemy.position, player) < t.scale * 0.47 &&
        distance(t.position, player) > 1 &&
        distance(t.position, enemy.position) > 1,
    );
}
const sightRange = (state: State) =>
  (isNight(state.elapsed)
    ? CONFIG.senses.enemySightAtNight
    : CONFIG.senses.enemySightByDay) * sightShare(state);
export function canSee(enemy: Enemy, state: State, trees: Grid<Tree>) {
  const prey = preyFor(enemy, state);
  if (isPredator(enemy) && !isExposed(prey, state)) return false;
  const player = prey.position;
  const range = distance(enemy.position, player);
  if (enemy.mode === "attack" && range < RELENTLESS_DISTANCE) return true;
  if (range > sightRange(state) * noticeShare(prey)) return false;
  const bearing = angleDelta(angleTo(enemy.position, player), enemy.heading);
  const isAlert = enemy.mode !== "roam";
  if (!isAlert && Math.abs(bearing) > BEHAVIOR[enemy.kind].fieldOfView / 2)
    return false;
  return !isObstructed(enemy, state, trees);
}
export function smells(
  enemy: Enemy,
  state: State,
  prey: Player = preyFor(enemy, state),
) {
  return (
    isPredator(enemy) &&
    isExposed(prey, state) &&
    distance(enemy.position, prey.position) <=
      PREDATOR_SMELL * noticeShare(prey) &&
    enemy.mode !== "flee"
  );
}
/** Hunters appear beyond the reach of their nose, but they already follow a trail. */
const isOnDistantTrail = (enemy: Enemy, prey: Player) =>
  enemy.hunter &&
  isPredator(enemy) &&
  distance(enemy.position, prey.position) > PREDATOR_SMELL;
/** Walks to the target, around everything that players have built. */
function walk(enemy: Enemy, { target: goal, speed }: Move, tick: EnemyTick) {
  const target =
    enemy.altitude > 0 ? goal : tick.barriers.detour(enemy.position, goal);
  if (isPredator(enemy)) {
    run(enemy, { target, speed }, tick);
    return;
  }
  enemy.heading = angleTo(enemy.position, target);
  slide(enemy, { target, speed }, tick);
}
/** Turns towards a direction, as fast as the body allows. Returns what is left to turn. */
function turn(enemy: Enemy, course: number, dt: number) {
  const limit = BEHAVIOR[enemy.kind].turnSpeed * dt;
  const missing = angleDelta(course, enemy.heading);
  const turned = clamp(missing, -limit, limit);
  enemy.heading = angleDelta(enemy.heading + turned, 0);
  return Math.abs(missing - turned);
}
/** Four legs only carry an animal forwards. It slows down until it faces its way. */
function run(enemy: Enemy, { target, speed }: Move, tick: EnemyTick) {
  const { dt } = tick;
  const gap = distance(enemy.position, target);
  if (!gap) return;
  const direct = angleTo(enemy.position, target);
  const probe = towards(
    enemy.position,
    direct,
    Math.min(gap, TRUNK_LOOK_AHEAD),
  );
  const trunk = trunkAt(probe, tick);
  const course = trunk ? angleTo(trunk.position, probe) + Math.PI / 2 : direct;
  const pace = speed * Math.max(0, Math.cos(turn(enemy, course, dt)));
  const step = Math.min(pace * dt, gap);
  stand(
    enemy,
    outsideTrunks(towards(enemy.position, enemy.heading, step), tick),
  );
}
const trunkSpace = ({ scale }: Tree) => scale * 0.5 + 0.45;
/** The trunk, wall or stone at this point, with the room that a body needs around it. */
function trunkAt(
  point: Vec2,
  { trees, obstacles, state }: EnemyTick,
): Obstacle | undefined {
  const tree = trees
    .near(point, 2)
    .find(
      (t) =>
        (state.treeHp[t.id] ?? t.hp) > 0 &&
        distance(t.position, point) < trunkSpace(t),
    );
  if (tree) return { position: tree.position, radius: trunkSpace(tree) };
  const solid = obstacles
    .near(point, LARGEST_OBSTACLE)
    .find((o) => distance(o.position, point) < o.radius + BODY_ROOM);
  return (
    solid && { position: solid.position, radius: solid.radius + BODY_ROOM }
  );
}
function outsideTrunks(point: Vec2, tick: EnemyTick) {
  const trunk = trunkAt(point, tick);
  return trunk
    ? towards(trunk.position, angleTo(trunk.position, point), trunk.radius)
    : point;
}
/** Moves without a change of heading: a lunge, or a step of a wild human. */
function slide(enemy: Enemy, { target, speed }: Move, tick: EnemyTick) {
  const step = Math.min(speed * tick.dt, distance(enemy.position, target));
  let next = towards(enemy.position, angleTo(enemy.position, target), step);
  if (enemy.altitude > 0) {
    enemy.position = next;
    return;
  }
  const trunk = trunkAt(next, tick);
  if (trunk)
    next = towards(
      enemy.position,
      angleTo(trunk.position, next) + Math.PI / 2,
      speed * tick.dt,
    );
  stand(enemy, next);
}
/** Puts the body down on the ground, but not into the campfire or out of the world. */
function stand(enemy: Enemy, place: Vec2) {
  let next = place;
  if (radius(next) < CAMPFIRE_BLOCK_RADIUS)
    next = polar(CAMPFIRE_BLOCK_RADIUS, Math.atan2(next.x, next.z));
  enemy.position = bound(next, WORLD_RADIUS - 2);
}
function fleeTo(enemy: Enemy, fromCamp: number) {
  const { x, z } = enemy.position;
  enemy.mode = "flee";
  enemy.phase = "ready";
  enemy.target = polar(
    Math.min(WORLD_RADIUS - 3, fromCamp),
    Math.atan2(x, z) || 0.1,
  );
}
/** Ends a raid: the enemy runs out of the forest. */
export function withdraw(enemy: Enemy) {
  enemy.raid = false;
  fleeTo(enemy, WORLD_RADIUS);
}
function chooseMode(enemy: Enemy, tick: EnemyTick): EnemyMode {
  const { state } = tick;
  if (canSee(enemy, state, tick.trees)) return "attack";
  if (enemy.raid) return "raid";
  const prey = preyFor(enemy, state);
  if (smells(enemy, state, prey) || isOnDistantTrail(enemy, prey))
    return "track";
  const isPreyByFire =
    isPredator(enemy) &&
    isNight(state.elapsed) &&
    !isExposed(prey, state) &&
    distance(enemy.position, prey.position) <= PREDATOR_SMELL;
  return isPreyByFire ? "prowl" : "roam";
}
function changeMode(enemy: Enemy, mode: EnemyMode, cues: Cue[]) {
  if (enemy.mode === mode) return;
  if (mode === "attack") cues.push(cueFor("charge", enemy));
  if (mode === "roam") enemy.wander = 0;
  enemy.mode = mode;
}
export function updateEnemy(enemy: Enemy, tick: EnemyTick) {
  const { state, dt } = tick;
  const isEveryoneSafe = standingPlayers(state).every(
    (player) => !isExposed(player, state),
  );
  enemy.staggerGuard = Math.max(0, enemy.staggerGuard - dt);
  if (isPredator(enemy)) {
    if (safeAt(enemy.position, state.fuel))
      fleeTo(enemy, animalLine(state.fuel) + PROWL_MARGIN);
    else if (enemy.hunter && isEveryoneSafe && !isNight(state.elapsed))
      fleeTo(enemy, WORLD_RADIUS);
  }
  if (enemy.mode === "flee") {
    if (distance(enemy.position, enemy.target) > 3) {
      walk(enemy, { target: enemy.target, speed: FLEE_SPEED }, tick);
      return;
    }
    enemy.mode = "roam";
  }
  if (enemy.phase !== "ready") {
    continueAttack(enemy, tick);
    return;
  }
  if (enemy.altitude > 0) {
    actOnTower(enemy, tick);
    return;
  }
  changeMode(enemy, chooseMode(enemy, tick), tick.cues);
  if (isTooNearFire(enemy, state)) backOff(enemy, tick);
  else ACT[enemy.mode](enemy, tick);
}
/** Fights on the platform, or goes down when nobody is left there. */
function actOnTower(enemy: Enemy, tick: EnemyTick) {
  const { state, dt } = tick;
  const tower = towerUnder(enemy, state);
  const prey = preyFor(enemy, state);
  const isPreyThere = tower && isUp(prey) && towerUnder(prey, state) === tower;
  if (!isPreyThere) descend(enemy, tower, dt);
  else if (isOnTop(enemy)) pressAttack(enemy, tick);
  else climbUp(enemy, tower, dt);
}
/** Only prey outside the firelight brings an animal closer to the fire. */
const isTooNearFire = (enemy: Enemy, { fuel }: State) =>
  isPredator(enemy) &&
  (enemy.mode === "prowl" || enemy.mode === "roam") &&
  radius(enemy.position) < animalLine(fuel);
function backOff(enemy: Enemy, tick: EnemyTick) {
  const { x, z } = enemy.position;
  const target = polar(
    animalLine(tick.state.fuel) + PROWL_MARGIN,
    Math.atan2(x, z),
  );
  walk(enemy, { target, speed: BEHAVIOR[enemy.kind].trackSpeed }, tick);
}
const ACT: Record<EnemyMode, (enemy: Enemy, tick: EnemyTick) => void> = {
  attack: pressAttack,
  track: (enemy, tick) =>
    walk(
      enemy,
      {
        target: preyFor(enemy, tick.state).position,
        speed: BEHAVIOR[enemy.kind].trackSpeed,
      },
      tick,
    ),
  raid: marchOnCamp,
  prowl: prowlAroundFire,
  roam,
  flee: () => {},
};
function pressAttack(enemy: Enemy, tick: EnemyTick) {
  const { state, cues } = tick;
  const prey = preyFor(enemy, state);
  const player = prey.position;
  const { reach, chargeSpeed, windupSeconds } = BEHAVIOR[enemy.kind];
  const range = distance(enemy.position, player);
  const refuge = isSameLevel(enemy, prey) ? undefined : towerUnder(prey, state);
  if (enemy.kind === "thrower") {
    keepThrowing(enemy, prey, tick);
    return;
  }
  if (refuge) {
    besiege(enemy, refuge, tick);
    return;
  }
  const isBehindFence = isFenceBetween(state, enemy.position, player);
  const attackers = state.enemies.filter(
    (e) =>
      e.hp > 0 &&
      (e.phase === "windup" || e.phase === "recover") &&
      preyFor(e, state) === prey,
  ).length;
  const isCrowded =
    attackers >= CONFIG.maxSimultaneousAttackers &&
    range < CIRCLE_DISTANCE + 1.5;
  if (isCrowded && !isBehindFence) circlePlayer(enemy, tick);
  else if (range > reach * 0.85 || isBehindFence)
    walk(enemy, { target: player, speed: chargeSpeed }, tick);
  else if (isFacing(enemy, player, tick.dt)) {
    enemy.phase = "windup";
    enemy.phaseTime = windupSeconds;
    enemy.heading = angleTo(enemy.position, player);
    cues.push(cueFor("windup", enemy));
  }
}
/** Throwers keep their distance and need a moment for every stone. */
function keepThrowing(enemy: Enemy, prey: Player, tick: EnemyTick) {
  const { reach, chargeSpeed, trackSpeed, windupSeconds } = BEHAVIOR.thrower;
  const range = distance(enemy.position, prey.position);
  if (range > reach * 0.9) {
    walk(enemy, { target: prey.position, speed: chargeSpeed }, tick);
    return;
  }
  const bearing = angleTo(enemy.position, prey.position);
  const isTooClose = range < CONFIG.thrower.retreatDistance;
  if (isTooClose && range > CORNERED_DISTANCE) {
    const target = towards(enemy.position, bearing + Math.PI, 2);
    slide(enemy, { target, speed: trackSpeed }, tick);
    enemy.heading = bearing;
    return;
  }
  enemy.phase = "windup";
  enemy.phaseTime = windupSeconds;
  enemy.heading = bearing;
  tick.cues.push(cueFor("windup", enemy));
}
/** Aims at the end of the wind-up, so a player who then moves on is safe. */
function throwStone(enemy: Enemy, { state, cues }: EnemyTick) {
  const prey = preyFor(enemy, state);
  const { stoneSpeed, lobSpeed } = CONFIG.thrower;
  const isLob = isFenceBetween(state, enemy.position, prey.position);
  const { damage } = enemyStats(enemy, dayFrom(state.elapsed));
  const speed = isLob ? lobSpeed : stoneSpeed;
  enemy.heading = angleTo(enemy.position, prey.position);
  state.missiles.push(stoneOf(enemy, prey, { state, speed, damage }));
  cues.push(cueFor("miss", enemy));
}
/** Raiders fight faster while their chief is near. */
const isLed = ({ kind, position }: Enemy, { enemies }: State) =>
  kind !== "chief" &&
  !isAnimal(kind) &&
  enemies.some(
    (other) =>
      other.kind === "chief" &&
      other.hp > 0 &&
      distance(other.position, position) < CONFIG.chief.commandReach,
  );
/** Animals turn to their prey first. Wild people spin around at once. */
const isFacing = (enemy: Enemy, prey: Vec2, dt: number) =>
  !isPredator(enemy) ||
  turn(enemy, angleTo(enemy.position, prey), dt) < STRIKE_ANGLE;
/** Wild people climb after the player. Animals wait below. */
function besiege(enemy: Enemy, tower: Structure, tick: EnemyTick) {
  if (isPredator(enemy)) {
    circlePlayer(enemy, tick);
    return;
  }
  const speed = BEHAVIOR[enemy.kind].chargeSpeed;
  walk(enemy, { target: ladderFoot(tower), speed }, tick);
  startClimb(enemy, tower, tick.state);
}
/** Everybody goes the same way round, so that nobody runs into the others. */
function circlePlayer(enemy: Enemy, tick: EnemyTick) {
  const player = preyFor(enemy, tick.state).position;
  const bearing = angleTo(player, enemy.position) + 0.5;
  const move = {
    target: towards(player, bearing, CIRCLE_DISTANCE),
    speed: CIRCLE_SPEED,
  };
  if (isPredator(enemy)) {
    run(enemy, move, tick);
    return;
  }
  slide(enemy, move, tick);
  enemy.heading = angleTo(enemy.position, player);
}
function continueAttack(enemy: Enemy, tick: EnemyTick) {
  const { lungeSpeed, recoverSeconds, standoff } = BEHAVIOR[enemy.kind];
  enemy.phaseTime -= tick.dt;
  const isOver = enemy.phaseTime <= 0;
  if (enemy.phase === "windup") {
    const target = towards(enemy.position, enemy.heading, 1);
    if (
      distance(enemy.position, preyFor(enemy, tick.state).position) > standoff
    )
      slide(enemy, { target, speed: lungeSpeed }, tick);
    if (!isOver) return;
    if (enemy.kind === "thrower") throwStone(enemy, tick);
    else strike(enemy, tick);
    enemy.phase = "recover";
    enemy.phaseTime =
      recoverSeconds *
      (isLed(enemy, tick.state) ? CONFIG.chief.recoverShare : 1);
    return;
  }
  if (enemy.phase === "recover" && isPredator(enemy) && enemy.kind !== "bear")
    circlePlayer(enemy, tick);
  if (isOver) enemy.phase = "ready";
}
function strike(enemy: Enemy, { state, cues }: EnemyTick) {
  const player = preyFor(enemy, state);
  const isInReach =
    isUp(player) &&
    isSameLevel(enemy, player) &&
    !isFenceBetween(state, enemy.position, player.position) &&
    distance(enemy.position, player.position) <= BEHAVIOR[enemy.kind].reach;
  const isProtected = isPredator(enemy) && !isExposed(player, state);
  if (!isInReach || isProtected) {
    cues.push(cueFor("miss", enemy));
    return;
  }
  const { damage } = enemyStats(enemy, dayFrom(state.elapsed));
  player.hp = Math.max(0, player.hp - damage);
  player.harm = enemy.kind;
  cues.push({
    kind: "playerHurt",
    damage,
    playerId: player.id,
    ...cueSource(enemy),
  });
}
/** A blow during the wind-up breaks the attack, but not twice in quick succession. */
export function interruptAttack(enemy: Enemy) {
  const isInterrupted =
    enemy.phase === "windup" &&
    enemy.staggerGuard <= 0 &&
    BEHAVIOR[enemy.kind].canBeInterrupted;
  if (isInterrupted) {
    enemy.phase = "stagger";
    enemy.phaseTime = STAGGER_SECONDS;
    enemy.staggerGuard = STAGGER_GUARD_SECONDS;
  }
  return isInterrupted;
}
function marchOnCamp(enemy: Enemy, tick: EnemyTick) {
  const { x, z } = enemy.position;
  enemy.target = polar(3.2, Math.atan2(x, z));
  if (distance(enemy.position, enemy.target) > 0.5)
    walk(
      enemy,
      { target: enemy.target, speed: BEHAVIOR[enemy.kind].trackSpeed },
      tick,
    );
  else
    enemy.heading = angleTo(
      enemy.position,
      preyFor(enemy, tick.state).position,
    );
}
/** Circles around the camp in the dark and waits for somebody to leave the fire. */
function prowlAroundFire(enemy: Enemy, tick: EnemyTick) {
  const side = Number(enemy.id.slice(1)) % 2 ? 1 : -1;
  const { x, z } = enemy.position;
  const target = polar(
    animalLine(tick.state.fuel) + PROWL_MARGIN,
    Math.atan2(x, z) + side * PROWL_STEP,
  );
  walk(enemy, { target, speed: PROWL_SPEED }, tick);
}
function roam(enemy: Enemy, tick: EnemyTick) {
  const { state, dt } = tick;
  enemy.wander -= dt;
  if (enemy.wander <= 0 || distance(enemy.position, enemy.target) < 2) {
    enemy.wander = 7 + randomStep(state) * 14;
    const bearing = randomStep(state) * Math.PI * 2;
    const share = randomStep(state);
    enemy.target = enemy.lair
      ? towards(enemy.lair, bearing, share * GUARD_RADIUS)
      : bound(
          towards(enemy.position, bearing, 8 + share * 22),
          WORLD_RADIUS - 2,
        );
  }
  const isTargetNearFire = radius(enemy.target) < animalLine(state.fuel);
  if (isPredator(enemy) && isTargetNearFire) enemy.wander = 0;
  else walk(enemy, { target: enemy.target, speed: ROAM_SPEED }, tick);
}
const PERSONAL_SPACE = 1.1;
/** Pushes overlapping fighters apart, so that a pack surrounds instead of stacking up. */
export function separate(enemies: Enemy[]) {
  enemies.forEach((a, i) => {
    for (const b of enemies.slice(i + 1)) {
      if (!isSameLevel(a, b) || isOnLadder(a) || isOnLadder(b)) continue;
      const gap = distance(a.position, b.position);
      if (gap >= PERSONAL_SPACE) continue;
      const push = (PERSONAL_SPACE - gap) / 2;
      const bearing = gap > 0.001 ? angleTo(a.position, b.position) : i;
      b.position = towards(b.position, bearing, push);
      a.position = towards(a.position, bearing + Math.PI, push);
    }
  });
}
/** Nobody can stand inside the player: the player's body pushes them back. */
export function keepStandoff(enemies: Enemy[], player: Player) {
  for (const enemy of enemies) {
    if (!isSameLevel(enemy, player) || isOnLadder(enemy)) continue;
    const { standoff } = BEHAVIOR[enemy.kind];
    if (distance(enemy.position, player.position) < standoff)
      enemy.position = towards(
        player.position,
        angleTo(player.position, enemy.position),
        standoff,
      );
  }
}
/** Ends a tick: whatever moved the enemy, it stays outside of walls and on its platform. */
export function settle(
  enemy: Enemy,
  before: Vec2,
  { state, barriers }: Pick<EnemyTick, "state" | "barriers">,
) {
  const tower = towerUnder(enemy, state);
  if (tower && isOnTop(enemy))
    enemy.position = keepOnPlatform(tower, enemy.position);
  else if (!enemy.altitude)
    enemy.position = barriers.stop(before, enemy.position);
}
