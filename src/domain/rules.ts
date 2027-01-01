import { CONFIG } from "../config";
import {
  AXE_COMBAT_DAMAGE,
  AXE_DAMAGE,
  BAG_CAPACITY,
  DAY_SECONDS,
  DAYLIGHT_SECONDS,
  DIFFICULTIES,
  ENEMY_STATS,
  FUEL_SECONDS,
  MAX_HP,
  MAX_STAMINA,
  NO_PLANT_RADIUS,
  PLANTED_TREE_HP,
  PLANT_GROWTH_SECONDS,
  RESOURCE_NAMES,
  SPEAR_DAMAGE,
  TOOL_NAMES,
} from "./constants";
import { clamp, radius, rng } from "./math";
import type {
  Difficulty,
  Enemy,
  EnemyKind,
  FuelKind,
  GroundKind,
  Level,
  Loot,
  Plant,
  Player,
  ResourceKind,
  State,
  Tree,
  TreeKind,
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
const TREE_KINDS: TreeKind[] = ["pine", "spruce", "birch"];
/** Smallest size of a planted tree, and the range above it. */
const PLANTED_SCALE = { least: 0.78, spread: 0.44 } as const;
/**
 * Random numbers that belong to one plant. They come from its place and number,
 * so a save needs no extra data and all players see the same tree.
 */
export const chanceOf = ({ id, position: { x, z } }: Plant, seed: number) =>
  rng(
    seed ^
      Math.imul(Number(id.slice(1)), 0x9e3779b1) ^
      Math.imul(Math.round(x * 100), 0x85ebca6b) ^
      Math.imul(Math.round(z * 100), 0xc2b2ae35),
  );
/** What a planted seed becomes. */
export function treeFrom(plant: Plant, seed: number): Tree {
  const random = chanceOf(plant, seed);
  return {
    id: plant.id,
    position: plant.position,
    kind: TREE_KINDS[Math.floor(random() * TREE_KINDS.length)]!,
    scale: PLANTED_SCALE.least + random() * PLANTED_SCALE.spread,
    level: 1,
    hp: PLANTED_TREE_HP,
  };
}
export const isFuel = (kind: GroundKind): kind is FuelKind =>
  kind in FUEL_SECONDS;
/** The place in the bag of the fuel to burn next: the chosen one, or the first other one. */
export function fuelIndex({ inventory, selected }: Player) {
  const chosen = inventory[selected];
  return chosen && isFuel(chosen) ? selected : inventory.findIndex(isFuel);
}
export const capacity = ({ bag, hasPouch }: Pick<Player, "bag" | "hasPouch">) =>
  BAG_CAPACITY[bag] + (hasPouch ? CONFIG.garments.pouchPlaces : 0);
export const canPickup = (player: Player) =>
  player.inventory.length < capacity(player);
export const choppingDamage = ({ axe }: Player) => AXE_DAMAGE[axe];
export function combatDamage(player: Player) {
  if (player.slot === 1) return AXE_COMBAT_DAMAGE[player.axe];
  if (player.slot === 2) return SPEAR_DAMAGE[player.spear];
  return 0;
}
export const canCut = (tree: Tree, axe: Level) => axe >= tree.level;
/** Damaged settings and first visits get the middle difficulty. */
export const readDifficulty = (value: unknown): Difficulty =>
  DIFFICULTIES.find((known) => known === value) ?? "medium";
const ANIMALS: ReadonlySet<EnemyKind> = new Set(["wolf", "alpha", "bear"]);
/** Animals fear the fire. All other enemies are wild people. */
export const isAnimal = (kind: EnemyKind) => ANIMALS.has(kind);
/** The share of their full strength that animals have on this day. */
export function predatorStrength(day: number) {
  const { firstDayShare, fullStrengthDay } = CONFIG.predatorGrowth;
  const progress = clamp((day - 1) / (fullStrengthDay - 1), 0, 1);
  return firstDayShare + (1 - firstDayShare) * progress;
}
export function enemyStats(
  { kind, level }: Pick<Enemy, "kind" | "level">,
  day: number,
) {
  const levels = ENEMY_STATS[kind];
  const { hp, damage } = levels[Math.min(levels.length, level) - 1]!;
  const strength = isAnimal(kind) ? predatorStrength(day) : 1;
  return {
    hp: Math.round(hp * strength),
    damage: Math.round(damage * strength),
  };
}
export const HOST_ID = "P1";
/** Players appear on a ring around the fire, outside its stones. */
export const CAMP_RING = 5;
export function createPlayer(id: string, name: string): Player {
  return {
    id,
    name,
    look: "man",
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
    isCrouching: false,
    axe: 1,
    spear: 0,
    bag: 1,
    inventory: [],
    kits: { fence: 0, torch: 0, tower: 0, gate: 0, trap: 0, bell: 0 },
    kit: "fence",
    slot: 1,
    selected: 0,
    hasCoat: false,
    hasArmor: false,
    hasPouch: false,
    hasBoots: false,
    javelins: 0,
    deeds: { kills: 0, trees: 0, metres: 0 },
    harm: null,
    thirdPerson: false,
    attackCooldown: 0,
  };
}
export function createState(
  seed: number,
  difficulty: Difficulty = "hard",
): State {
  return {
    version: 4,
    seed,
    difficulty,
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
    missiles: [],
    foundLandmarks: [],
    radioParts: 0,
    siegeDay: 0,
    siegeWaves: 0,
    isRescued: false,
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
  const stored = player.inventory[index];
  if (!stored || !isFuel(stored)) return null;
  takeItem(player, index);
  state.fuel += FUEL_SECONDS[stored];
  return stored;
}
