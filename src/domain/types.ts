import type { FUEL_SECONDS } from "./constants";
export type Vec2 = { x: number; z: number };
export type Level = 1 | 2 | 3;
export type Difficulty = "easy" | "medium" | "hard";
export type FuelKind = keyof typeof FUEL_SECONDS;
/** What enemies and landmarks give. It does not burn. */
export type MaterialKind = "pelt" | "bone" | "part";
/** Everything that takes a place in the bag. */
export type ResourceKind = FuelKind | MaterialKind;
/** Everything that can lie on the ground. Throwing spears need no place in the bag. */
export type GroundKind = ResourceKind | "javelin";
export type ToolKind = "axe" | "spear" | "bag";
/** Axe, spear, bag and the things to build. */
export type Slot = 1 | 2 | 3 | 4;
export type TreeKind = "pine" | "spruce" | "birch";
export type Tree = {
  id: string;
  position: Vec2;
  kind: TreeKind;
  scale: number;
  level: Level;
  hp: number;
};
export type Resource = {
  id: string;
  position: Vec2;
  kind: GroundKind;
  /** The game time at which it disappears. */
  until?: number;
};
export type Loot =
  | { kind: "resource"; resource: ResourceKind }
  | { kind: "upgrade"; tool: ToolKind; level: Level };
export type Chest = { id: string; position: Vec2; loot: Loot };
export type StructureKind =
  "fence" | "torch" | "tower" | "gate" | "trap" | "bell";
/** Everything that the crafting table makes. */
export type RecipeKind = StructureKind | GarmentKind | "javelins";
/** What a player wears after crafting it. */
export type GarmentKind = "coat" | "armor" | "pouch" | "boots";
export type Cost = { readonly planks: number } & {
  readonly [Kind in ResourceKind]?: number;
};
/** Places that are worth a long walk. Smoke or a light shows them from far away. */
export type LandmarkKind =
  "cabin" | "wreck" | "stones" | "camp" | "cave" | "plane" | "mast";
export type Landmark = {
  id: string;
  kind: LandmarkKind;
  position: Vec2;
  /** Direction of the front. The chests are there. */
  yaw: number;
};
/** A round thing that enemies walk around. */
export type Obstacle = { position: Vec2; radius: number };
export type Structure = {
  id: string;
  kind: StructureKind;
  position: Vec2;
  /** Direction of the front. The ladder of a tower is there. */
  yaw: number;
  /** How often a trap has already closed. */
  bites?: number;
};
/** A finished thing that a player has put on the ground. Anyone can take it. */
export type Crate = { id: string; position: Vec2; kind: StructureKind };
export type EnemyKind =
  "wolf" | "alpha" | "bear" | "human" | "thrower" | "brute" | "chief";
export type EnemyMode = "roam" | "track" | "attack" | "flee" | "raid" | "prowl";
/** Every bite or blow is announced by a wind-up that the player can dodge or interrupt. */
export type AttackPhase = "ready" | "windup" | "recover" | "stagger";
export type Enemy = {
  id: string;
  kind: EnemyKind;
  level: Level;
  position: Vec2;
  /** Height of the feet above the ground. Only towers lift a body. */
  altitude: number;
  hp: number;
  heading: number;
  mode: EnemyMode;
  phase: AttackPhase;
  phaseTime: number;
  staggerGuard: number;
  target: Vec2;
  raid: boolean;
  /** Hunters appear far away, follow the trail of a player and leave the world once they lose the trail. */
  hunter: boolean;
  /** Guards of a landmark stay around this place. */
  lair?: Vec2;
  /** Came in place of a stronger enemy, and brings the radio part of that enemy. */
  hasPart?: boolean;
  wander: number;
  deadTime: number;
};
export type Plant = { id: string; position: Vec2; plantedAt: number };
/** "down" can still be helped by a friend. "out" waits for the next dawn. */
export type Condition = "up" | "down" | "out";
/** Which of the two main characters a player has chosen. */
export type Look = "man" | "woman";
export type Gesture = "wave" | "point";
/** What hurt a player last. */
export type Harm = EnemyKind | "cold";
/** What a player has done in this forest, for the last screen. */
export type Deeds = { kills: number; trees: number; metres: number };
/** Something that flies. Heights and speeds are metres in the world. */
export type Missile = {
  id: string;
  kind: "stone" | "javelin";
  position: Vec2;
  height: number;
  velocity: { x: number; y: number; z: number };
  damage: number;
  /** The enemy or the player who has thrown it. */
  throwerId: string;
};
export type Player = {
  id: string;
  name: string;
  look: Look;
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
  /** Height of the feet above the ground. */
  altitude: number;
  yaw: number;
  pitch: number;
  hp: number;
  stamina: number;
  exhausted: boolean;
  isCrouching: boolean;
  axe: Level;
  spear: Level | 0;
  bag: Level;
  inventory: ResourceKind[];
  /** Finished things that wait to be built. */
  kits: Record<StructureKind, number>;
  /** The kit that the next click builds. */
  kit: StructureKind;
  slot: Slot;
  selected: number;
  hasCoat: boolean;
  hasArmor: boolean;
  hasPouch: boolean;
  hasBoots: boolean;
  javelins: number;
  deeds: Deeds;
  harm: Harm | null;
  thirdPerson: boolean;
  attackCooldown: number;
};
export type State = {
  version: 4;
  seed: number;
  difficulty: Difficulty;
  /** Length of a day when the game was saved. The configuration can change it. */
  daySeconds: number;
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
  /** Logs that already lie in the blueprint of the crafting table. */
  tableLogs: number;
  /** Planks at the table. They belong to the whole team. */
  planks: number;
  /** Replaced, never changed in place, so that readers notice every change. */
  structures: Structure[];
  crates: Crate[];
  enemies: Enemy[];
  randomCounter: number;
  raidDay: number;
  scoutDay: number;
  warnDay: number;
  leftoverDay?: number;
  nextHuntAt: number;
  nextId: number;
  missiles: Missile[];
  foundLandmarks: string[];
  /** Parts that are already in the radio. */
  radioParts: number;
  /** The day of the last raid. 0 before the call for help. */
  siegeDay: number;
  /** Waves of the siege that have already come. */
  siegeWaves: number;
  isRescued: boolean;
  /** Set for forests from before the landmarks. Their guards still have to come. */
  needsGuards?: boolean;
  dead: boolean;
};
export type GeneratedWorld = {
  trees: Tree[];
  resources: Resource[];
  chests: Chest[];
  landmarks: Landmark[];
};
export type Target =
  | { kind: "tree"; tree: Tree }
  | { kind: "resource"; resource: Resource }
  | { kind: "chest"; chest: Chest }
  | { kind: "enemy"; enemy: Enemy }
  | { kind: "companion"; player: Player }
  | { kind: "structure"; structure: Structure }
  | { kind: "crate"; crate: Crate }
  | { kind: "fire" }
  | { kind: "table" }
  | { kind: "grinder" }
  | { kind: "radio" };
export type GameEvent = {
  id: number;
  message: string;
  tone: "info" | "danger" | "success" | "chat";
  at: number;
  /** The player who says it. */
  speakerId?: string;
  /** Only this player sees the message. Everyone sees messages without it. */
  playerId?: string;
};
export type SwingResult = "wood" | "hit" | "air";
export type WorkSound = "saw" | "hammer" | "gate" | "bell" | "trap" | "radio";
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
  | {
      kind: "swing";
      playerId: string;
      position: Vec2;
      result: SwingResult;
      /** The place of the thing that was hit. */
      mark?: Vec2;
    }
  | {
      kind: "fell";
      treeId: string;
      position: Vec2;
      /** The direction in which the tree falls. */
      heading: number;
    }
  | { kind: "throw"; playerId: string | null; position: Vec2 }
  | { kind: "gesture"; playerId: string; gesture: Gesture }
  | { kind: "work"; work: WorkSound; position: Vec2 };
export type EnemyCue = Extract<Cue, { enemyId: string }>;
