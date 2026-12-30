import { DAY_SECONDS, MAX_STAMINA } from "./constants";
import { isUp, revive } from "./players";
import { createPlayer, enemyStats, HOST_ID } from "./rules";
import type { Enemy, Player, State } from "./types";
const V1_DAY_SECONDS = 120;
const TIME_SCALE = DAY_SECONDS / V1_DAY_SECONDS;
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
type StateV2 = Omit<State, "player" | "companions" | "guestKeys"> & {
  player: Partial<Player> & Pick<Player, "hp">;
  companions?: Player[];
  guestKeys?: Record<string, string>;
};
export type StoredState = StateV2 | StateV1;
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
/** Version 1 days lasted 2 minutes. Scaling every clock keeps the day number and hour. */
function migrateV1({ nightSpawnTime: _unused, ...old }: StateV1): StateV2 {
  const elapsed = old.elapsed * TIME_SCALE;
  return {
    ...old,
    version: 2,
    elapsed,
    fuel: old.fuel * TIME_SCALE,
    player: { ...old.player, stamina: MAX_STAMINA, exhausted: false },
    plants: old.plants.map((plant) => ({
      ...plant,
      plantedAt: plant.plantedAt * TIME_SCALE,
    })),
    enemies: old.enemies.filter((enemy) => enemy.hp > 0).map(migrateEnemy),
    scoutDay: 0,
    nextHuntAt: elapsed,
  };
}
/** Friends join again by themselves, so a loaded game starts with one standing player. */
function complete(stored: StateV2): State {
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
  if (stored.version === 2) return complete(stored);
  if (stored.version === 1) return complete(migrateV1(stored));
  return null;
}
