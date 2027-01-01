import { CONFIG } from "../config";
import { PREDATOR_SPAWN_DISTANCE, WORLD_RADIUS } from "./constants";
import { cueFor, isPredator, randomStep, spawnEnemy } from "./enemies";
import { isRaidDay, isSiegeDay } from "./forecast";
import { guardsOf } from "./landmarks";
import { nightKind } from "./weather";
import { activePlayers, standingPlayers } from "./players";
import { distance, polar, radius, towards } from "./math";
import { dayFrom, isNight, safeAt } from "./rules";
import type {
  Cue,
  Difficulty,
  Enemy,
  EnemyKind,
  GameEvent,
  Landmark,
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
/** People who came for a raid and gave up are gone at this distance. */
const LEFT_DISTANCE = 75;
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
  const haste =
    nightKind(state) === "bloodMoon" ? CONFIG.specialNights.bloodMoonPause : 1;
  return (shortest + randomStep(state) * (longest - shortest)) * haste;
}
/** Who comes in a raid of this size. Later raids bring stronger people. */
export function partyOf(day: number, size: number): EnemyKind[] {
  const isFrom = (firstDay: number) => (day >= firstDay ? 1 : 0);
  const chiefs = isRaidDay(day) ? isFrom(raids.firstChiefDay) : 0;
  const brutes = isFrom(raids.firstBruteDay) * Math.ceil(size / 6);
  const throwers = isFrom(raids.firstThrowerDay) * Math.ceil(size / 4);
  const special: EnemyKind[] = [
    ...Array<EnemyKind>(chiefs).fill("chief"),
    ...Array<EnemyKind>(brutes).fill("brute"),
    ...Array<EnemyKind>(throwers).fill("thrower"),
  ].slice(0, size);
  return [...special, ...Array<EnemyKind>(size - special.length).fill("human")];
}
type Recruit = { kind: EnemyKind; hasPart?: boolean };
/** On easier levels an ordinary person comes in place of a missing enemy, with the same radio part. */
export function recruit(kind: EnemyKind, difficulty: Difficulty): Recruit {
  const missing: readonly EnemyKind[] = CONFIG.difficulties[difficulty].missing;
  if (!missing.includes(kind)) return { kind };
  return { kind: "human", hasPart: "part" in CONFIG.enemyLoot[kind] };
}
const recruitAll = (party: EnemyKind[], { difficulty }: State) =>
  party.map((kind) => recruit(kind, difficulty));
/** Guards wait at their landmarks from the first day on. */
export function placeGuards(state: State, landmarks: Landmark[]) {
  const isFarFromEverybody = (place: Vec2) =>
    activePlayers(state).every(
      ({ position }) => distance(position, place) >= PREDATOR_SPAWN_DISTANCE,
    );
  for (const { kind, level, position } of landmarks.flatMap(guardsOf))
    if (isFarFromEverybody(position))
      spawnEnemy(state, {
        ...recruit(kind, state.difficulty),
        level,
        position,
        lair: position,
      });
}
/** They come from all sides at once. */
function spawnRaiders(state: State, party: Recruit[]) {
  const count = party.length;
  const day = dayFrom(state.elapsed);
  const start = randomStep(state) * Math.PI * 2;
  party.forEach((raider, i) =>
    spawnEnemy(state, {
      ...raider,
      level: levelForDay(day),
      position: polar(
        42 + randomStep(state) * 10,
        start + (i * Math.PI * 2) / count + randomStep(state) * 0.3,
      ),
      mode: "raid",
      raid: true,
    }),
  );
}
/** One wave of the siege. On every difficulty the chief leads the last one. */
export function spawnWave(state: State, size: number, isLast: boolean) {
  const party = recruitAll(partyOf(dayFrom(state.elapsed), size), state);
  spawnRaiders(state, isLast ? [{ kind: "chief" }, ...party.slice(1)] : party);
}
function updateRaids({ state, notify }: SpawnTick) {
  const day = dayFrom(state.elapsed);
  const night = isNight(state.elapsed);
  if (isSiegeDay(state, day)) return;
  const team = activePlayers(state).length;
  if (isRaidDay(day) && state.warnDay !== day) {
    state.warnDay = day;
    notify("Šią naktį prie laužo atvyks laukiniai žmonės!", "danger");
  }
  if (isRaidDay(day) && night && state.raidDay !== day) {
    state.raidDay = day;
    const party = partyOf(day, sharedRaidSize(raidSize(day), team));
    spawnRaiders(state, recruitAll(party, state));
    notify("Užpuolimas! Laukiniai žmonės artėja prie laužo.", "danger");
  }
  if (
    !isRaidDay(day) &&
    day >= raids.firstScoutDay &&
    night &&
    state.scoutDay !== day
  ) {
    state.scoutDay = day;
    const scouts = sharedRaidSize(day >= raids.secondScoutDay ? 2 : 1, team);
    spawnRaiders(state, Array<Recruit>(scouts).fill({ kind: "human" }));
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
/** Guards of a landmark stay. Everybody else came for a raid. */
const hasLeft = (enemy: Enemy, state: State) =>
  !isPredator(enemy) &&
  !enemy.raid &&
  !enemy.lair &&
  activePlayers(state).every(
    ({ position }) => distance(enemy.position, position) > LEFT_DISTANCE,
  );
/** Old corpses and hunters that gave up leave the world, which keeps saves compact. */
export const removeGoneEnemies = (state: State) => {
  state.enemies = state.enemies.filter((e) =>
    e.hp > 0
      ? !hasLostTrail(e, state) && !hasLeft(e, state)
      : e.deadTime < CORPSE_SECONDS,
  );
};
