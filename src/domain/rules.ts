import {
  AXE_COMBAT_DAMAGE,
  AXE_DAMAGE,
  BAG_CAPACITY,
  DAY_SECONDS,
  DAYLIGHT_SECONDS,
  ENEMY_STATS,
  FUEL_SECONDS,
  MAX_HP,
  MAX_STAMINA,
  NO_PLANT_RADIUS,
  PLANT_GROWTH_SECONDS,
  RESOURCE_NAMES,
  SPEAR_DAMAGE,
  TOOL_NAMES,
} from "./constants";
import { clamp, radius } from "./math";
import type {
  EnemyKind,
  Level,
  Loot,
  Plant,
  Player,
  ResourceKind,
  State,
  Tree,
  Vec2,
} from "./types";
export const dayFrom = (elapsed: number) =>
  Math.floor(elapsed / DAY_SECONDS) + 1;
export const isNight = (elapsed: number) =>
  elapsed % DAY_SECONDS >= DAYLIGHT_SECONDS;
export const fireRadius = (fuel: number) =>
  fuel <= 0 ? 0 : 5 + Math.sqrt(fuel / FUEL_SECONDS.log) * 4.3;
export const safeAt = (p: Vec2, fuel: number) =>
  fuel > 0 && radius(p) <= fireRadius(fuel);
export const canPlant = (p: Vec2, fuel: number) =>
  radius(p) > NO_PLANT_RADIUS && !safeAt(p, fuel);
/** 0 for a seed that was just planted, 1 for a full-grown tree. */
export const growthOf = ({ plantedAt }: Plant, elapsed: number) =>
  clamp((elapsed - plantedAt) / PLANT_GROWTH_SECONDS, 0, 1);
export const capacity = (level: Level) => BAG_CAPACITY[level];
export const canPickup = ({ inventory, bag }: Player) =>
  inventory.length < capacity(bag);
export const choppingDamage = ({ axe }: Player) => AXE_DAMAGE[axe];
export function combatDamage(player: Player) {
  if (player.slot === 1) return AXE_COMBAT_DAMAGE[player.axe];
  if (player.slot === 2) return SPEAR_DAMAGE[player.spear];
  return 0;
}
export const canCut = (tree: Tree, level: Level) => !tree.large || level > 1;
export const enemyStats = (kind: EnemyKind, level: Level) =>
  ENEMY_STATS[kind][Math.min(ENEMY_STATS[kind].length - 1, level - 1)]!;
export const HOST_ID = "P1";
/** Players appear on a ring around the fire, outside its stones. */
export const CAMP_RING = 5;
export function createPlayer(id: string, name: string): Player {
  return {
    id,
    name,
    isConnected: true,
    condition: "up",
    downTime: 0,
    revival: 0,
    helperId: null,
    placements: 0,
    position: { x: 0, z: CAMP_RING },
    altitude: 0,
    yaw: Math.PI,
    pitch: 0,
    hp: MAX_HP,
    stamina: MAX_STAMINA,
    exhausted: false,
    axe: 1,
    spear: 0,
    bag: 1,
    inventory: [],
    kits: { fence: 0, torch: 0, tower: 0, gate: 0 },
    kit: "fence",
    slot: 1,
    selected: 0,
    thirdPerson: false,
    attackCooldown: 0,
  };
}
export function createState(seed: number): State {
  return {
    version: 4,
    seed,
    daySeconds: DAY_SECONDS,
    elapsed: 0,
    fuel: 0,
    player: createPlayer(HOST_ID, ""),
    companions: [],
    guestKeys: {},
    treeHp: {},
    collected: [],
    drops: [],
    openedChests: [],
    lootedChests: [],
    plants: [],
    tableLogs: 0,
    planks: 0,
    structures: [],
    crates: [],
    enemies: [],
    randomCounter: 0,
    raidDay: 0,
    scoutDay: 0,
    warnDay: 0,
    nextHuntAt: 0,
    nextId: 1,
    dead: false,
  };
}
export const lootName = (loot: Loot) =>
  loot.kind === "resource"
    ? RESOURCE_NAMES[loot.resource]
    : `${TOOL_NAMES[loot.tool]} · ${loot.level} lygis`;
/** Takes an item out of the bag and keeps the selection inside it. */
export function takeItem(player: Player, index: number): ResourceKind | null {
  const [kind] = player.inventory.splice(index, 1);
  player.selected = Math.max(
    0,
    Math.min(player.selected, player.inventory.length - 1),
  );
  return kind ?? null;
}
export function addFuel(
  state: State,
  index: number,
  player = state.player,
): ResourceKind | null {
  const kind = takeItem(player, index);
  if (kind) state.fuel += FUEL_SECONDS[kind];
  return kind;
}
