import { CONFIG } from "../config";
import { PREDATOR_SPAWN_DISTANCE, WORLD_RADIUS } from "./constants";
import { cueFor, isPredator, randomStep, spawnEnemy } from "./enemies";
import { activePlayers, standingPlayers } from "./players";
import { distance, polar, radius, towards } from "./math";
import { dayFrom, isNight, safeAt } from "./rules";
import type {
  Cue,
  Enemy,
  GameEvent,
  Level,
  Player,
  State,
  Vec2,
} from "./types";
export type SpawnTick = {
  state: State;
  cues: Cue[];
  notify: (message: GameEvent["message"], tone: GameEvent["tone"]) => void;
};
const { raids, hunts } = CONFIG;
/** Members of a pack appear this far from its den. */
const PACK_SPREAD = 2.5;
const DEN_DISTANCE = PREDATOR_SPAWN_DISTANCE + PACK_SPREAD;
const DEN_DISTANCE_SPREAD = 14;
/** So many directions around the player are tried for a den. */
const DEN_BEARINGS = 24;
const HUNTER_LOST_DISTANCE = PREDATOR_SPAWN_DISTANCE + 70;
const CORPSE_SECONDS = 25;
const isRaidDay = (day: number) => day % raids.intervalDays === 0;
export const raidSize = (day: number) =>
  Math.min(
    raids.maxSize,
    raids.firstSize + Math.floor(day / raids.daysPerExtraRaider),
  );
/** More players make bigger raids and packs. One player gets the original game. */
export const sharedRaidSize = (size: number, players: number) =>
  Math.min(
    raids.maxSharedSize,
    Math.ceil(size * (1 + raids.sharePerFriend * (players - 1))),
  );
export const sharedPackSize = (size: number, players: number) =>
  Math.min(hunts.maxSharedPackSize, size + players - 1);
const levelForDay = (day: number): Level => (day < 20 ? 1 : day < 50 ? 2 : 3);
const levelForDepth = (depth: number): Level =>
  depth > 0.7 ? 3 : depth > 0.36 ? 2 : 1;
export const packSize = (day: number, luck: number) =>
  Math.max(
    1,
    Math.min(hunts.maxPackSize, 1 + Math.floor(day / hunts.daysPerExtraWolf)) -
      Math.round(luck),
  );
function huntInterval(state: State) {
  const [shortest, longest] = isNight(state.elapsed)
    ? hunts.pauseAtNight
    : hunts.pauseByDay;
  return shortest + randomStep(state) * (longest - shortest);
}
function spawnRaiders(state: State, size: number) {
  const count = sharedRaidSize(size, activePlayers(state).length);
  const day = dayFrom(state.elapsed);
  const start = randomStep(state) * Math.PI * 2;
  for (let i = 0; i < count; i++)
    spawnEnemy(state, {
      kind: "human",
      level: levelForDay(day),
      position: polar(
        42 + randomStep(state) * 10,
        start + (i * Math.PI * 2) / count + randomStep(state) * 0.3,
      ),
      mode: "raid",
      raid: true,
    });
}
function updateRaids({ state, notify }: SpawnTick) {
  const day = dayFrom(state.elapsed);
  const night = isNight(state.elapsed);
  if (isRaidDay(day) && state.warnDay !== day) {
    state.warnDay = day;
    notify("Šią naktį prie laužo atvyks laukiniai žmonės!", "danger");
  }
  if (isRaidDay(day) && night && state.raidDay !== day) {
    state.raidDay = day;
    spawnRaiders(state, raidSize(day));
    notify("Užpuolimas! Laukiniai žmonės artėja prie laužo.", "danger");
  }
  if (
    !isRaidDay(day) &&
    day >= raids.firstScoutDay &&
    night &&
    state.scoutDay !== day
  ) {
    state.scoutDay = day;
    spawnRaiders(state, day >= raids.secondScoutDay ? 2 : 1);
    notify("Kažkas slenka link laužo…", "danger");
  }
  const isMorningAfter = !night && day > 1 && state.leftoverDay !== day;
  if (isMorningAfter) {
    state.leftoverDay = day;
    if (state.enemies.some((e) => e.raid && e.hp > 0))
      notify("Laukiniai žmonės dar liko prie laužo.", "danger");
  }
}
function updateHunts({ state, cues }: SpawnTick) {
  if (state.elapsed < state.nextHuntAt) return;
  const day = dayFrom(state.elapsed);
  state.nextHuntAt = state.elapsed + huntInterval(state);
  const isFirstMorning = day === 1 && !isNight(state.elapsed);
  const hunters = state.enemies.filter((e) => e.hunter && e.hp > 0).length;
  const friends = activePlayers(state).length - 1;
  const room = hunts.maxHunters + friends * hunts.huntersPerFriend - hunters;
  if (isFirstMorning || room <= 0) return;
  const prey = huntedPlayer(state);
  const den = findDen(state, prey);
  if (!den) return;
  const pack = spawnPack(state, { prey, den, room });
  cues.push(cueFor("howl", pack[0]!));
}
/** Players who stand far apart can leave no free place, then no pack comes. */
function findDen(state: State, prey: Player) {
  const start = randomStep(state) * Math.PI * 2;
  const range = DEN_DISTANCE + randomStep(state) * DEN_DISTANCE_SPREAD;
  return Array.from({ length: DEN_BEARINGS }, (_, i) =>
    towards(prey.position, start + (i * Math.PI * 2) / DEN_BEARINGS, range),
  ).find((place) => canHoldDen(place, state));
}
const canHoldDen = (place: Vec2, state: State) =>
  radius(place) <= WORLD_RADIUS - 3 - PACK_SPREAD &&
  !safeAt(place, state.fuel) &&
  activePlayers(state).every(
    ({ position }) => distance(place, position) >= DEN_DISTANCE,
  );
/** One player needs no draw, which keeps the hunts of old saves unchanged. */
function huntedPlayer(state: State) {
  const players = standingPlayers(state);
  if (players.length < 2) return players[0] ?? state.player;
  return players[Math.floor(randomStep(state) * players.length)]!;
}
type Hunt = { prey: Player; den: Vec2; room: number };
/** The place of the prey sets the level: the den is far away and says little. */
function spawnPack(state: State, { prey, den, room }: Hunt) {
  const day = dayFrom(state.elapsed);
  const level = Math.max(
    levelForDay(day),
    levelForDepth(radius(prey.position) / WORLD_RADIUS),
  ) as Level;
  const size = Math.min(
    room,
    sharedPackSize(
      packSize(day, randomStep(state)),
      activePlayers(state).length,
    ),
  );
  const hasAlpha = size > 1 && randomStep(state) < 0.35;
  return Array.from({ length: size }, (_, i) =>
    spawnEnemy(state, {
      kind: hasAlpha && i === 0 ? "alpha" : "wolf",
      level,
      position: towards(den, (i * Math.PI * 2) / size, i ? PACK_SPREAD : 0),
      hunter: true,
    }),
  );
}
export function updateSpawns(tick: SpawnTick) {
  updateRaids(tick);
  updateHunts(tick);
}
const hasLostTrail = (enemy: Enemy, state: State) =>
  enemy.hunter &&
  isPredator(enemy) &&
  activePlayers(state).every(
    ({ position }) => distance(enemy.position, position) > HUNTER_LOST_DISTANCE,
  );
/** Old corpses and hunters that gave up leave the world, which keeps saves compact. */
export const removeGoneEnemies = (state: State) => {
  state.enemies = state.enemies.filter((e) =>
    e.hp > 0 ? !hasLostTrail(e, state) : e.deadTime < CORPSE_SECONDS,
  );
};
