import { WORLD_RADIUS } from "./constants";
import { cueFor, isPredator, randomStep, spawnEnemy } from "./enemies";
import { activePlayers, standingPlayers } from "./players";
import { bound, distance, polar, radius, towards } from "./math";
import { dayFrom, isNight, safeAt } from "./rules";
import type { Cue, Enemy, GameEvent, Level, State } from "./types";
export type SpawnTick = {
  state: State;
  cues: Cue[];
  notify: (message: GameEvent["message"], tone: GameEvent["tone"]) => void;
};
const RAID_INTERVAL_DAYS = 5;
const FIRST_RAID_SIZE = 2;
const DAYS_PER_EXTRA_RAIDER = 20;
const MAX_RAID_SIZE = 6;
/** Every friend raises the size of a raid by half. */
const RAID_SHARE_PER_FRIEND = 0.5;
const MAX_SHARED_RAID_SIZE = 12;
const FIRST_SCOUT_DAY = 3;
const SECOND_SCOUT_DAY = 35;
const MAX_HUNTERS = 7;
const MAX_PACK_SIZE = 4;
const HUNTERS_PER_FRIEND = 2;
const MAX_SHARED_PACK_SIZE = 6;
const DAYS_PER_EXTRA_WOLF = 6;
const HUNTER_LOST_DISTANCE = 120;
const CORPSE_SECONDS = 25;
const isRaidDay = (day: number) => day % RAID_INTERVAL_DAYS === 0;
export const raidSize = (day: number) =>
  Math.min(
    MAX_RAID_SIZE,
    FIRST_RAID_SIZE + Math.floor(day / DAYS_PER_EXTRA_RAIDER),
  );
/** More players make bigger raids and packs. One player gets the original game. */
export const sharedRaidSize = (size: number, players: number) =>
  Math.min(
    MAX_SHARED_RAID_SIZE,
    Math.ceil(size * (1 + RAID_SHARE_PER_FRIEND * (players - 1))),
  );
export const sharedPackSize = (size: number, players: number) =>
  Math.min(MAX_SHARED_PACK_SIZE, size + players - 1);
const levelForDay = (day: number): Level => (day < 20 ? 1 : day < 50 ? 2 : 3);
const levelForDepth = (depth: number): Level =>
  depth > 0.7 ? 3 : depth > 0.36 ? 2 : 1;
export const packSize = (day: number, luck: number) =>
  Math.max(
    1,
    Math.min(MAX_PACK_SIZE, 1 + Math.floor(day / DAYS_PER_EXTRA_WOLF)) -
      Math.round(luck),
  );
const huntInterval = (state: State) =>
  isNight(state.elapsed)
    ? 38 + randomStep(state) * 24
    : 110 + randomStep(state) * 70;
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
    day >= FIRST_SCOUT_DAY &&
    night &&
    state.scoutDay !== day
  ) {
    state.scoutDay = day;
    spawnRaiders(state, day >= SECOND_SCOUT_DAY ? 2 : 1);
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
  const room = MAX_HUNTERS + friends * HUNTERS_PER_FRIEND - hunters;
  if (isFirstMorning || room <= 0) return;
  const den = bound(
    towards(
      huntedPlayer(state).position,
      randomStep(state) * Math.PI * 2,
      48 + randomStep(state) * 14,
    ),
    WORLD_RADIUS - 3,
  );
  if (safeAt(den, state.fuel)) return;
  const pack = spawnPack(state, den, room);
  cues.push(cueFor("howl", pack[0]!));
}
/** One player needs no draw, which keeps the hunts of old saves unchanged. */
function huntedPlayer(state: State) {
  const players = standingPlayers(state);
  if (players.length < 2) return players[0] ?? state.player;
  return players[Math.floor(randomStep(state) * players.length)]!;
}
function spawnPack(state: State, den: Enemy["position"], room: number) {
  const day = dayFrom(state.elapsed);
  const level = Math.max(
    levelForDay(day),
    levelForDepth(radius(den) / WORLD_RADIUS),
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
      position: bound(
        towards(den, (i * Math.PI * 2) / size, i ? 2.5 : 0),
        WORLD_RADIUS - 3,
      ),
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
