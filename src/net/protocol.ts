import type { Action, PlaceKind, TargetRef } from "../domain/actions";
import { RECIPE_KINDS } from "../domain/structures";
import type {
  AttackPhase,
  Cue,
  Enemy,
  EnemyKind,
  EnemyMode,
  GameEvent,
  Gesture,
  Level,
  Look,
  Missile,
  Player,
  Slot,
  State,
  Vec2,
} from "../domain/types";
/** Raise this number with every change of the messages or of the rules. */
export const PROTOCOL_VERSION = 10;
export const MAX_NAME_LENGTH = 16;
/** What a guest decides alone: movement and the choice of tools. */
export type Pose = Pick<
  Player,
  | "position"
  | "altitude"
  | "yaw"
  | "pitch"
  | "stamina"
  | "exhausted"
  | "isCrouching"
  | "slot"
  | "selected"
  | "placements"
>;
export type GuestMessage =
  | { type: "join"; version: number; name: string; look: Look; key: string }
  | { type: "pose"; pose: Pose }
  | { type: "act"; action: Action }
  | { type: "say"; text: string }
  | { type: "leave" };
export type EnemyTuple = [
  id: string,
  kind: EnemyKind,
  level: Level,
  x: number,
  z: number,
  heading: number,
  hp: number,
  mode: EnemyMode,
  phase: AttackPhase,
  phaseTime: number,
  deadTime: number,
  altitude: number,
];
/** Parts of the world that change rarely. They are sent only after a change. */
export const WORLD_KEYS = [
  "difficulty",
  "treeHp",
  "collected",
  "drops",
  "openedChests",
  "lootedChests",
  "plants",
  "tableLogs",
  "planks",
  "structures",
  "crates",
  "foundLandmarks",
  "radioParts",
  "siegeDay",
  "siegeWaves",
  "isRescued",
] as const;
export type WorldPart = Partial<Pick<State, (typeof WORLD_KEYS)[number]>>;
export type Snapshot = {
  elapsed: number;
  fuel: number;
  dead: boolean;
  players: Player[];
  enemies: EnemyTuple[];
  missiles: Missile[];
  world: WorldPart;
  events: GameEvent[];
};
export type RefusalReason = "full" | "version";
export type HostMessage =
  | { type: "welcome"; playerId: string; seed: number; snapshot: Snapshot }
  | { type: "refuse"; reason: RefusalReason }
  | { type: "snapshot"; snapshot: Snapshot }
  | { type: "cues"; cues: Cue[] }
  | { type: "close" };
const LARGEST_GUEST_MESSAGE = 2000;
const LONGEST_KEY = 64;
/** The rules shorten chat further. This only keeps nonsense out. */
const LONGEST_CHAT = 400;
const ACTIONS: Action["kind"][] = [
  "interact",
  "feed",
  "plant",
  "drop",
  "attack",
  "throw",
  "gesture",
  "craft",
  "build",
  "dismantle",
];
const PLACES: PlaceKind[] = ["fire", "table", "grinder", "radio"];
const GESTURES: Gesture[] = ["wave", "point"];
const TARGETS: string[] = [
  "tree",
  "resource",
  "chest",
  "enemy",
  "companion",
  "structure",
  "crate",
];
type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null;
const isShortText = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= LONGEST_KEY;
const isPoint = (value: unknown): value is Vec2 =>
  isObject(value) && Number.isFinite(value.x) && Number.isFinite(value.z);
const isSlot = (value: unknown): value is Slot =>
  value === 1 || value === 2 || value === 3 || value === 4;
export const cleanName = (name: string) =>
  name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
function readPose(value: unknown): Pose | null {
  if (!isObject(value) || !isPoint(value.position) || !isSlot(value.slot))
    return null;
  const { position, slot, yaw, pitch, stamina, selected, placements } = value;
  const { altitude } = value;
  const numbers = [altitude, yaw, pitch, stamina, selected, placements];
  if (!numbers.every(Number.isFinite)) return null;
  return {
    position: { x: position.x, z: position.z },
    altitude: altitude as number,
    slot,
    yaw: yaw as number,
    pitch: pitch as number,
    stamina: stamina as number,
    selected: Math.max(0, Math.floor(selected as number)),
    placements: placements as number,
    exhausted: value.exhausted === true,
    isCrouching: value.isCrouching === true,
  };
}
function readTarget(value: unknown): TargetRef | undefined {
  if (!isObject(value)) return undefined;
  const place = PLACES.find((kind) => kind === value.kind);
  if (place) return { kind: place };
  return TARGETS.includes(String(value.kind)) && isShortText(value.id)
    ? ({ kind: value.kind, id: value.id } as TargetRef)
    : undefined;
}
function readAction(value: unknown): Action | null {
  if (!isObject(value)) return null;
  const kind = ACTIONS.find((known) => known === value.kind);
  if (!kind) return null;
  const target = readTarget(value.target);
  const item = RECIPE_KINDS.find((known) => known === value.item);
  const gesture = GESTURES.find((known) => known === value.gesture);
  return {
    kind,
    ...(target && { target }),
    ...(item && { item }),
    ...(gesture && { gesture }),
  };
}
/** Everything that is not a known look, also a damaged setting, is the first one. */
export const readLook = (value: unknown): Look =>
  value === "woman" ? "woman" : "man";
function readJoin({ version, name, look, key }: Fields): GuestMessage | null {
  if (typeof version !== "number" || typeof name !== "string") return null;
  return isShortText(key)
    ? {
        type: "join",
        version,
        name: cleanName(name),
        look: readLook(look),
        key,
      }
    : null;
}
/** Guests are other computers, so the host checks every field that it uses. */
export function readGuestMessage(text: string): GuestMessage | null {
  if (text.length > LARGEST_GUEST_MESSAGE) return null;
  const value = parse(text);
  if (!isObject(value)) return null;
  switch (value.type) {
    case "join":
      return readJoin(value);
    case "pose": {
      const pose = readPose(value.pose);
      return pose && { type: "pose", pose };
    }
    case "act": {
      const action = readAction(value.action);
      return action && { type: "act", action };
    }
    case "say": {
      const { text: words } = value;
      return typeof words === "string" && words.length <= LONGEST_CHAT
        ? { type: "say", text: words }
        : null;
    }
    case "leave":
      return { type: "leave" };
    default:
      return null;
  }
}
const isSnapshot = (value: unknown): value is Snapshot =>
  isObject(value) &&
  Number.isFinite(value.elapsed) &&
  Number.isFinite(value.fuel) &&
  isObject(value.world) &&
  [value.players, value.enemies, value.missiles, value.events].every(
    Array.isArray,
  );
/** The guest trusts the rules of the host, but not the shape of its messages. */
export function readHostMessage(text: string): HostMessage | null {
  const value = parse(text);
  if (!isObject(value)) return null;
  const isValid =
    value.type === "close" ||
    value.type === "refuse" ||
    (value.type === "cues" && Array.isArray(value.cues)) ||
    (value.type === "snapshot" && isSnapshot(value.snapshot)) ||
    (value.type === "welcome" &&
      isShortText(value.playerId) &&
      Number.isFinite(value.seed) &&
      isSnapshot(value.snapshot));
  return isValid ? (value as HostMessage) : null;
}
function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
const round = (value: number) => Math.round(value * 100) / 100;
export const packEnemy = (enemy: Enemy): EnemyTuple => [
  enemy.id,
  enemy.kind,
  enemy.level,
  round(enemy.position.x),
  round(enemy.position.z),
  round(enemy.heading),
  enemy.hp,
  enemy.mode,
  enemy.phase,
  round(enemy.phaseTime),
  round(enemy.deadTime),
  round(enemy.altitude),
];
export function unpackEnemy(tuple: EnemyTuple): Enemy {
  const [id, kind, level, x, z, heading, hp, mode, phase, ...rest] = tuple;
  const [phaseTime, deadTime, altitude] = rest;
  return {
    id,
    kind,
    level,
    position: { x, z },
    altitude,
    heading,
    hp,
    mode,
    phase,
    phaseTime,
    deadTime,
    target: { x, z },
    staggerGuard: 0,
    wander: 0,
    raid: false,
    hunter: false,
  };
}
