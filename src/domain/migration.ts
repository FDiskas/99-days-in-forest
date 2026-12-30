import { DAY_SECONDS, MAX_FUEL, MAX_STAMINA } from "./constants";
import { isUp, revive } from "./players";
import { createPlayer, enemyStats, HOST_ID } from "./rules";
import type { Enemy, Plant, Player, State } from "./types";
const V1_DAY_SECONDS = 120;
const V2_DAY_SECONDS = 600;
const V1_TIME_SCALE = V2_DAY_SECONDS / V1_DAY_SECONDS;
const V2_TIME_SCALE = DAY_SECONDS / V2_DAY_SECONDS;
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
  "version" | "player" | "companions" | "guestKeys"
> & {
  version: 2;
  player: Partial<Player> & Pick<Player, "hp">;
  companions?: Player[];
  guestKeys?: Record<string, string>;
};
type StateV3 = Omit<StateV2, "version"> & { version: 3 };
export type StoredState = StateV3 | StateV2 | StateV1;
const migrateEnemy = (old: EnemyV1): Enemy => ({
  id: old.id,
  kind: old.kind,
  level: old.level,
  position: old.position,
  hp: enemyStats(old.kind, old.level).hp,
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
  return {
    ...old,
    version: 2,
    elapsed,
    fuel: old.fuel * V1_TIME_SCALE,
    player: { ...old.player, stamina: MAX_STAMINA, exhausted: false },
    plants: scalePlants(old.plants, V1_TIME_SCALE),
    enemies: old.enemies.filter((enemy) => enemy.hp > 0).map(migrateEnemy),
    scoutDay: 0,
    nextHuntAt: elapsed,
  };
}
/** Version 2 days lasted 10 minutes. Fuel and the wait for the next hunt stay in seconds. */
function migrateV2(old: StateV2): StateV3 {
  const elapsed = old.elapsed * V2_TIME_SCALE;
  return {
    ...old,
    version: 3,
    elapsed,
    fuel: Math.min(MAX_FUEL, old.fuel),
    plants: scalePlants(old.plants, V2_TIME_SCALE),
    nextHuntAt: elapsed + (old.nextHuntAt - old.elapsed),
  };
}
/** Friends join again by themselves, so a loaded game starts with one standing player. */
function complete(stored: StateV3): State {
  const player = { ...createPlayer(HOST_ID, ""), ...stored.player };
  if (!isUp(player)) revive(player);
  const companions = (stored.companions ?? []).map((companion) => ({
    ...companion,
    isConnected: false,
  }));
  return {
    ...stored,
    player,
    companions,
    guestKeys: stored.guestKeys ?? {},
  };
}
/** Returns the save in the current format, or null when the format is unknown. */
export function migrateSave(stored: StoredState): State | null {
  if (stored.version === 3) return complete(stored);
  if (stored.version === 2) return complete(migrateV2(stored));
  if (stored.version === 1) return complete(migrateV2(migrateV1(stored)));
  return null;
}
