import { CONFIG } from "../config";
import { DOWN_SECONDS, MAX_STAMINA, RETURN_HP, REVIVED_HP } from "./constants";
import { distance, polar } from "./math";
import { CAMP_RING, isAnimal, safeAt } from "./rules";
import type { EnemyKind, Player, State, ToolKind, Vec2 } from "./types";
export const MAX_PLAYERS = 4;
const TOOLS: ToolKind[] = ["axe", "spear", "bag"];
export const isUp = ({ condition }: Player) => condition === "up";
/** Everyone who takes part right now, the player of this computer first. */
export const activePlayers = ({
  player,
  companions,
}: Pick<State, "player" | "companions">) => [
  player,
  ...companions.filter((companion) => companion.isConnected),
];
export const standingPlayers = (state: Pick<State, "player" | "companions">) =>
  activePlayers(state).filter(isUp);
/** The friend whom a player without a body follows until dawn. */
export const watchedFriend = (state: State) =>
  state.player.condition === "out" ? standingPlayers(state)[0] : undefined;
export const playerById = (state: State, id: string) =>
  activePlayers(state).find((player) => player.id === id);
export const isExposed = (player: Player, state: Pick<State, "fuel">) =>
  !safeAt(player.position, state.fuel);
/** The share of the usual distance from which enemies notice this player. */
export const noticeShare = ({ isCrouching, hasBoots }: Player) =>
  (isCrouching ? CONFIG.senses.crouchNoticeShare : 1) *
  (hasBoots ? CONFIG.garments.bootsNoticeShare : 1);
/** A bite, a blow or a stone. Returns the health that it took through the armor. */
export function wound(player: Player, damage: number, attacker: EnemyKind) {
  const share = player.hasArmor ? CONFIG.garments.armorShare : 1;
  const dealt = Math.round(damage * share);
  player.hp = Math.max(0, player.hp - dealt);
  player.harm = attacker;
  return dealt;
}
const nearest = (players: Player[], position: Vec2) =>
  players.reduce((best, player) =>
    distance(player.position, position) < distance(best.position, position)
      ? player
      : best,
  );
/** Enemies hunt the nearest player who stands. Animals prefer those far from the fire. */
export function preyFor(
  { kind, position }: { kind: EnemyKind; position: Vec2 },
  state: State,
): Player {
  const standing = standingPlayers(state);
  if (standing.length < 2) return standing[0] ?? state.player;
  const exposed = isAnimal(kind)
    ? standing.filter((p) => isExposed(p, state))
    : [];
  return nearest(exposed.length ? exposed : standing, position);
}
const campSpot = (index: number) =>
  polar(CAMP_RING, (index * Math.PI * 2) / MAX_PLAYERS);
/** Moves a player to the fire. The counter tells the player's computer to follow. */
export function placeAtCamp(player: Player, index: number) {
  player.position = campSpot(index);
  player.altitude = 0;
  player.yaw = Math.atan2(-player.position.x, -player.position.z);
  player.placements++;
}
export function knockDown(player: Player) {
  player.condition = "down";
  player.hp = 0;
  player.isCrouching = false;
  player.downTime = DOWN_SECONDS;
  player.revival = 0;
  player.helperId = null;
}
function standUp(player: Player, hp: number) {
  player.condition = "up";
  player.hp = hp;
  player.downTime = player.revival = 0;
  player.helperId = null;
}
export const revive = (player: Player) => standUp(player, REVIVED_HP);
export function returnAtDawn(player: Player, index: number) {
  standUp(player, RETURN_HP);
  player.stamina = MAX_STAMINA;
  player.exhausted = false;
  placeAtCamp(player, index);
}
/** The whole team shares found tools, so newcomers start with them too. */
export function shareTools(from: Player, to: Player) {
  for (const tool of TOOLS)
    if (to[tool] < from[tool]) Object.assign(to, { [tool]: from[tool] });
}
