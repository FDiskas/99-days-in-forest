import { DAY_SECONDS, MAX_FUEL, MAX_HP, MAX_STAMINA } from "./constants";
import { isUp, revive } from "./players";
import {
  createPlayer,
  createState,
  dayFrom,
  enemyStats,
  HOST_ID,
} from "./rules";
import type { Enemy, Plant, Player, State } from "./types";
const V1_DAY_SECONDS = 120;
const V2_DAY_SECONDS = 600;
const V3_DAY_SECONDS = 300;
const V1_TIME_SCALE = V2_DAY_SECONDS / V1_DAY_SECONDS;
/** Towers came with version 4. Before, everybody stood on the ground. */
type Grounded<Body> = Omit<Body, "altitude"> & { altitude?: number };
type Added =
  | "difficulty"
  | "daySeconds"
  | "tableLogs"
  | "planks"
  | "structures"
  | "crates"
  | AddedWithLandmarks;
/** Landmarks came after the first version 4 saves. */
type AddedWithLandmarks =
  | "missiles"
  | "foundLandmarks"
  | "radioParts"
  | "siegeDay"
  | "siegeWaves"
  | "isRescued";
type EnemyV1 = Pick<
  Enemy,
  | "id"
  | "kind"
  | "level"
  | "position"
  | "hp"
  | "heading"
  | "target"
  | "raid"
  | "wander"
>;
export type StateV1 = Omit<
  State,
  | "version"
  | "player"
  | "companions"
  | "guestKeys"
  | "enemies"
  | Added
  | "scoutDay"
  | "nextHuntAt"
> & {
  version: 1;
  player: Partial<Player> & Pick<Player, "hp">;
  enemies: EnemyV1[];
  nightSpawnTime: number;
};
/** Saves from before the multiplayer game have no companions. */
type StateV2 = Omit<
  State,
  "version" | "player" | "companions" | "guestKeys" | "enemies" | Added
> & {
  version: 2;
  player: Partial<Player> & Pick<Player, "hp">;
  companions?: (Partial<Player> & Pick<Player, "id" | "name">)[];
  enemies: Grounded<Enemy>[];
  guestKeys?: Record<string, string>;
};
type StateV3 = Omit<StateV2, "version"> & { version: 3 };
/** Crates, landmarks and difficulties came after the first version 4 saves. */
type AddedToVersion4 = "crates" | "difficulty" | AddedWithLandmarks;
type StateV4 = Omit<StateV3, "version"> & { version: 4 } & Pick<
    State,
    Exclude<Added, AddedToVersion4>
  > &
  Partial<Pick<State, AddedToVersion4>>;
export type StoredState = StateV4 | StateV3 | StateV2 | StateV1;
const migrateEnemy = (old: EnemyV1, day: number): Enemy => ({
  id: old.id,
  kind: old.kind,
  level: old.level,
  position: old.position,
  altitude: 0,
  hp: enemyStats(old, day).hp,
  heading: old.heading,
  mode: old.raid ? "raid" : "roam",
  phase: "ready",
  phaseTime: 0,
  staggerGuard: 0,
  target: old.target,
  raid: old.raid,
  hunter: false,
  wander: old.wander,
  deadTime: 0,
});
const scalePlants = (plants: Plant[], scale: number) =>
  plants.map((plant) => ({ ...plant, plantedAt: plant.plantedAt * scale }));
/** Version 1 days lasted 2 minutes. Scaling every clock keeps the day number and hour. */
function migrateV1({ nightSpawnTime: _unused, ...old }: StateV1): StateV2 {
  const elapsed = old.elapsed * V1_TIME_SCALE;
  const day = Math.floor(old.elapsed / V1_DAY_SECONDS) + 1;
  return {
    ...old,
    version: 2,
    elapsed,
    fuel: old.fuel * V1_TIME_SCALE,
    player: { ...old.player, stamina: MAX_STAMINA, exhausted: false },
    plants: scalePlants(old.plants, V1_TIME_SCALE),
    enemies: old.enemies
      .filter((enemy) => enemy.hp > 0)
      .map((enemy) => migrateEnemy(enemy, day)),
    scoutDay: 0,
    nextHuntAt: elapsed,
  };
}
type Clock = Pick<State, "elapsed" | "fuel" | "plants" | "nextHuntAt">;
/**
 * Keeps the day number and the hour when a day gets another length.
 * Fuel and the wait for the next hunt stay in seconds.
 */
function changeDayLength<Save extends Clock>(
  old: Save,
  from: number,
  to: number,
) {
  if (from === to) return old;
  const elapsed = (old.elapsed * to) / from;
  return {
    ...old,
    elapsed,
    fuel: Math.min(MAX_FUEL, old.fuel),
    plants: scalePlants(old.plants, to / from),
    nextHuntAt: elapsed + (old.nextHuntAt - old.elapsed),
  };
}
/** Version 2 days lasted 10 minutes. */
const migrateV2 = (old: StateV2): StateV3 => ({
  ...changeDayLength(old, V2_DAY_SECONDS, V3_DAY_SECONDS),
  version: 3,
});
/** Version 3 had no crafting table, and its days always lasted 5 minutes. */
const migrateV3 = (old: StateV3): StateV4 => ({
  ...old,
  version: 4,
  daySeconds: V3_DAY_SECONDS,
  tableLogs: 0,
  planks: 0,
  structures: [],
});
/** Gates came after the first version 4 saves, so their kits can be missing. */
function completePlayer(
  stored: Partial<Player> & Pick<Player, "id" | "name">,
): Player {
  const fresh = createPlayer(stored.id, stored.name);
  return { ...fresh, ...stored, kits: { ...fresh.kits, ...stored.kits } };
}
/** Saves from before the difficulties hold animals at full strength. */
function weakenAnimals(enemies: Enemy[], day: number) {
  for (const enemy of enemies)
    enemy.hp = Math.min(enemy.hp, enemyStats(enemy, day).hp);
}
/** Friends join again by themselves, so a loaded game starts with one standing player. */
function complete(stored: StateV4): State {
  const save = changeDayLength(stored, stored.daySeconds, DAY_SECONDS);
  const player = completePlayer({ id: HOST_ID, name: "", ...save.player });
  if (!isUp(player)) revive(player);
  player.hp = Math.min(MAX_HP, player.hp);
  const companions = (save.companions ?? []).map((companion) => ({
    ...completePlayer(companion),
    isConnected: false,
  }));
  const enemies = save.enemies.map((enemy) => ({ altitude: 0, ...enemy }));
  if (!save.difficulty) weakenAnimals(enemies, dayFrom(save.elapsed));
  return {
    ...createState(save.seed),
    ...save,
    ...(!save.foundLandmarks && { needsGuards: true }),
    daySeconds: DAY_SECONDS,
    enemies,
    player,
    companions,
    guestKeys: save.guestKeys ?? {},
    crates: save.crates ?? [],
  };
}
/** Returns the save in the current format, or null when the format is unknown. */
export function migrateSave(stored: StoredState): State | null {
  switch (stored.version) {
    case 4:
      return complete(stored);
    case 3:
      return complete(migrateV3(stored));
    case 2:
      return complete(migrateV3(migrateV2(stored)));
    case 1:
      return complete(migrateV3(migrateV2(migrateV1(stored))));
    default:
      return null;
  }
}
