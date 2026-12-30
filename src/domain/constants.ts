export const DAYLIGHT_SECONDS = 180;
export const NIGHT_SECONDS = 120;
/** A whole day: daylight and night. */
export const DAY_SECONDS = DAYLIGHT_SECONDS + NIGHT_SECONDS;
export const WORLD_RADIUS = 420;
export const NO_PLANT_RADIUS = 12;
export const PLANT_GROWTH_SECONDS = 3 * DAY_SECONDS;
/** What a planted seed becomes. */
export const PLANTED_TREE = {
  kind: "pine",
  scale: 1,
  large: false,
  hp: 45,
} as const;
export const MAX_HP = 100;
export const FIRE_HEALING_PER_SECOND = 0.35;
export const PLAYER_SPEED = 4.4;
export const RUN_SPEED = 7.4;
export const MAX_STAMINA = 100;
export const SPRINT_COST_PER_SECOND = 12.5;
export const STAMINA_REGEN_PER_SECOND = 9;
/** After total exhaustion the player must recover this much before the next sprint. */
export const SPRINT_RECOVERY_STAMINA = 30;
export const FUEL_SECONDS = { log: 60, coal: 120, gas: 300, seed: 20 } as const;
/** Three days of fire. */
export const MAX_FUEL = 3 * DAY_SECONDS;
export const BAG_CAPACITY = [0, 5, 10, 15] as const;
export const AXE_DAMAGE = [0, 3, 5, 9] as const;
export const AXE_COMBAT_DAMAGE = [0, 6, 9, 14] as const;
export const SPEAR_DAMAGE = [0, 10, 16, 24] as const;
export const ATTACK_COOLDOWN = 0.5;
export const DAY_VISIBILITY = 170;
export const NIGHT_VISIBILITY = 46;
export const PREDATOR_SMELL = 80;
export const SOUND_DISTANCE = 24;
/** A player without health lies down this long. Friends can help until then. */
export const DOWN_SECONDS = 60;
export const REVIVE_SECONDS = 3;
export const REVIVE_REACH = 2.8;
export const REVIVED_HP = 35;
/** Health of a player who comes back at dawn. */
export const RETURN_HP = 60;
export const RESOURCE_NAMES = {
  log: "Malka",
  coal: "Anglis",
  gas: "Degalai",
  seed: "Sėkla",
} as const;
export const TOOL_NAMES = {
  axe: "Kirvis",
  spear: "Ietis",
  bag: "Maišas",
} as const;
export const ENEMY_STATS = {
  wolf: [
    { hp: 34, damage: 12 },
    { hp: 48, damage: 16 },
    { hp: 66, damage: 20 },
  ],
  alpha: [
    { hp: 50, damage: 16 },
    { hp: 70, damage: 20 },
    { hp: 95, damage: 25 },
  ],
  bear: [{ hp: 130, damage: 36 }],
  human: [
    { hp: 44, damage: 11 },
    { hp: 60, damage: 13 },
    { hp: 66, damage: 14 },
  ],
} as const;
