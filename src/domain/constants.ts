import { CONFIG } from "../config";
import type {
  Cost,
  Difficulty,
  EnemyKind,
  GroundKind,
  RecipeKind,
} from "./types";
const { day, player, recovery, weapons, fire, trees, crafting, senses } =
  CONFIG;
/** Puts an unused entry first, so that a level can be the index. */
const byLevel = <T extends readonly [number, number, number]>([
  first,
  second,
  third,
]: T) => [0, first, second, third] as const;
export const DAYLIGHT_SECONDS: number = day.daylightSeconds;
export const NIGHT_SECONDS: number = day.nightSeconds;
/** A whole day: daylight and night. */
export const DAY_SECONDS = DAYLIGHT_SECONDS + NIGHT_SECONDS;
export const WORLD_RADIUS = 420;
export const NO_PLANT_RADIUS = 12;
export const PLANT_GROWTH_DAYS: number = trees.plantGrowthDays;
export const PLANT_GROWTH_SECONDS = PLANT_GROWTH_DAYS * DAY_SECONDS;
export const PLANT_DISTANCE: number = trees.plantDistance;
export const TREE_HP = byLevel(trees.hp);
export const PLANTED_TREE_HP: number = TREE_HP[1];
export const LOGS_PER_TREE = byLevel(trees.logs);
export const MAX_HP: number = player.maxHp;
export const FIRE_HEALING_PER_SECOND: number = fire.healingPerSecond;
export const COLD_DAMAGE_PER_SECOND: number = CONFIG.cold.damagePerSecond;
export const PLAYER_SPEED: number = player.walkSpeed;
export const RUN_SPEED: number = player.runSpeed;
export const CLIMB_SPEED: number = player.climbSpeed;
export const CROUCH_SPEED: number = player.crouchSpeed;
export const JUMP_HEIGHT: number = player.jumpHeight;
export const MAX_STAMINA: number = player.maxStamina;
export const SPRINT_COST_PER_SECOND: number = player.sprintCostPerSecond;
export const STAMINA_REGEN_PER_SECOND: number = player.staminaRegenPerSecond;
export const SPRINT_RECOVERY_STAMINA: number = player.sprintRecoveryStamina;
export const FUEL_SECONDS = fire.fuelSeconds;
export const MAX_FUEL = fire.maxFuelDays * DAY_SECONDS;
export const BAG_CAPACITY = byLevel(player.bagCapacity);
export const AXE_DAMAGE = byLevel(weapons.axeChopping);
export const AXE_COMBAT_DAMAGE = byLevel(weapons.axeDamage);
export const SPEAR_DAMAGE = byLevel(weapons.spearDamage);
export const AXE_REACH: number = weapons.axeReach;
export const SPEAR_REACH: number = weapons.spearReach;
export const ATTACK_COOLDOWN: number = weapons.attackCooldownSeconds;
export const DAY_VISIBILITY: number = senses.dayVisibility;
export const NIGHT_VISIBILITY: number = senses.nightVisibility;
export const PREDATOR_SMELL: number = senses.predatorSmell;
export const PREDATOR_SPAWN_DISTANCE: number = CONFIG.predatorSpawnDistance;
export const SOUND_DISTANCE: number = senses.hearing;
export const DOWN_SECONDS: number = recovery.downSeconds;
export const REVIVE_SECONDS: number = recovery.reviveSeconds;
export const REVIVE_REACH: number = recovery.reviveReach;
export const REVIVED_HP: number = recovery.revivedHp;
export const RETURN_HP: number = recovery.returnHp;
export const TABLE_LOGS: number = crafting.tableLogs;
export const PLANKS_PER_LOG: number = crafting.planksPerLog;
export const RECIPES: Record<RecipeKind, Cost> = crafting.recipes;
export const JAVELINS_PER_CRAFT: number = crafting.javelinsPerCraft;
export const MAX_JAVELINS: number = weapons.maxJavelins;
export const RADIO_PARTS: number = CONFIG.finale.radioParts;
export const RESOURCE_NAMES = {
  log: "Malka",
  coal: "Anglis",
  gas: "Degalai",
  seed: "Sėkla",
  pelt: "Kailis",
  bone: "Kaulas",
  part: "Radijo detalė",
  javelin: "Metamoji ietis",
} as const satisfies Record<GroundKind, string>;
export const TREE_NAMES = {
  1: "Medis",
  2: "Didelis medis",
  3: "Milžiniškas medis",
} as const;
export const TOOL_NAMES = {
  axe: "Kirvis",
  spear: "Ietis",
  bag: "Maišas",
} as const;
export const STRUCTURE_NAMES = {
  fence: "Aukšta tvora",
  torch: "Fakelas",
  tower: "Bokštas",
  gate: "Vartai",
  trap: "Spąstai",
  bell: "Pavojaus varpas",
} as const;
export const RECIPE_NAMES: Record<RecipeKind, string> = {
  ...STRUCTURE_NAMES,
  coat: "Šiltas kailis",
  javelins: `Metamosios ietys ×${JAVELINS_PER_CRAFT}`,
  armor: "Kailio šarvai",
  pouch: "Kailinis krepšys",
  boots: "Kailiniai batai",
};
export const ENEMY_NAMES: Record<EnemyKind, string> = {
  wolf: "Vilkas",
  alpha: "Alpha vilkas",
  bear: "Meška",
  human: "Laukinis žmogus",
  thrower: "Metikas",
  brute: "Milžinas",
  chief: "Vadas",
};
export const DIFFICULTY_NAMES: Record<Difficulty, string> = {
  easy: "Lengvas",
  medium: "Vidutinis",
  hard: "Sunkus",
};
export const DIFFICULTIES = Object.keys(DIFFICULTY_NAMES) as Difficulty[];
export const LANDMARK_NAMES = {
  cabin: "Medžiotojo trobelė",
  wreck: "Senas sunkvežimis",
  stones: "Akmenų ratas",
  camp: "Laukinių žmonių stovykla",
  cave: "Meškos ola",
  plane: "Nukritęs lėktuvas",
  mast: "Radijo bokštas",
} as const;
export const ENEMY_STATS = {
  wolf: CONFIG.enemies.wolf.levels,
  alpha: CONFIG.enemies.alpha.levels,
  bear: CONFIG.enemies.bear.levels,
  human: CONFIG.enemies.human.levels,
  thrower: CONFIG.enemies.thrower.levels,
  brute: CONFIG.enemies.brute.levels,
  chief: CONFIG.enemies.chief.levels,
} as const;
