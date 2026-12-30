import type { FUEL_SECONDS } from "./constants";
export type Vec2 = { x: number; z: number };
export type Level = 1 | 2 | 3;
export type ResourceKind = keyof typeof FUEL_SECONDS;
export type ToolKind = "axe" | "spear" | "bag";
export type Slot = 1 | 2 | 3;
export type TreeKind = "pine" | "spruce" | "birch";
export type Tree = {
  id: string;
  position: Vec2;
  kind: TreeKind;
  scale: number;
  large: boolean;
  hp: number;
};
export type Resource = { id: string; position: Vec2; kind: ResourceKind };
export type Loot =
  | { kind: "resource"; resource: ResourceKind }
  | { kind: "upgrade"; tool: ToolKind; level: Level };
export type Chest = { id: string; position: Vec2; loot: Loot };
export type EnemyKind = "wolf" | "alpha" | "bear" | "human";
export type EnemyMode = "roam" | "track" | "attack" | "flee" | "raid" | "prowl";
/** Every bite or blow is announced by a wind-up that the player can dodge or interrupt. */
export type AttackPhase = "ready" | "windup" | "recover" | "stagger";
export type Enemy = {
  id: string;
  kind: EnemyKind;
  level: Level;
  position: Vec2;
  hp: number;
  heading: number;
  mode: EnemyMode;
  phase: AttackPhase;
  phaseTime: number;
  staggerGuard: number;
  target: Vec2;
  raid: boolean;
  /** Hunters are spawned near the player and leave the world once they lose the trail. */
  hunter: boolean;
  wander: number;
  deadTime: number;
};
export type Plant = { id: string; position: Vec2; plantedAt: number };
/** "down" can still be helped by a friend. "out" waits for the next dawn. */
export type Condition = "up" | "down" | "out";
export type Player = {
  id: string;
  name: string;
  isConnected: boolean;
  condition: Condition;
  /** Seconds left for a friend to help. */
  downTime: number;
  /** Seconds that the helper has already spent. */
  revival: number;
  helperId: string | null;
  /** Counts how often the rules moved this player, for example to the fire at dawn. */
  placements: number;
  position: Vec2;
  yaw: number;
  pitch: number;
  hp: number;
  stamina: number;
  exhausted: boolean;
  axe: Level;
  spear: Level | 0;
  bag: Level;
  inventory: ResourceKind[];
  slot: Slot;
  selected: number;
  thirdPerson: boolean;
  attackCooldown: number;
};
export type State = {
  version: 2;
  seed: number;
  elapsed: number;
  fuel: number;
  /** The player of this computer. */
  player: Player;
  companions: Player[];
  /** Secret keys of guests, so that a returning guest gets the same body back. */
  guestKeys: Record<string, string>;
  treeHp: Record<string, number>;
  collected: string[];
  drops: Resource[];
  openedChests: string[];
  lootedChests: string[];
  plants: Plant[];
  enemies: Enemy[];
  randomCounter: number;
  raidDay: number;
  scoutDay: number;
  warnDay: number;
  leftoverDay?: number;
  nextHuntAt: number;
  nextId: number;
  dead: boolean;
};
export type GeneratedWorld = {
  trees: Tree[];
  resources: Resource[];
  chests: Chest[];
};
export type Target =
  | { kind: "tree"; tree: Tree }
  | { kind: "resource"; resource: Resource }
  | { kind: "chest"; chest: Chest }
  | { kind: "enemy"; enemy: Enemy }
  | { kind: "companion"; player: Player }
  | { kind: "fire" };
export type GameEvent = {
  id: number;
  message: string;
  tone: "info" | "danger" | "success";
  at: number;
  /** Only this player sees the message. Everyone sees messages without it. */
  playerId?: string;
};
export type SwingResult = "wood" | "hit" | "air";
/** Momentary happenings for sound, camera and animation. They are never saved. */
export type Cue =
  | {
      kind:
        "howl" | "charge" | "windup" | "miss" | "stagger" | "wound" | "death";
      enemyId: string;
      enemyKind: EnemyKind;
      position: Vec2;
    }
  | {
      kind: "playerHurt";
      enemyId: string;
      enemyKind: EnemyKind;
      position: Vec2;
      damage: number;
      playerId: string;
    }
  | { kind: "swing"; playerId: string; position: Vec2; result: SwingResult };
export type EnemyCue = Exclude<Cue, { kind: "swing" }>;
