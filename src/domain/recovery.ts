import { REVIVE_REACH, REVIVE_SECONDS } from "./constants";
import { distance, polar } from "./math";
import {
  activePlayers,
  isUp,
  knockDown,
  playerById,
  returnAtDawn,
  revive,
  standingPlayers,
} from "./players";
import { dayFrom } from "./rules";
import type { GameEvent, Player, State } from "./types";
export type RecoveryTick = {
  state: State;
  dt: number;
  notify: (message: GameEvent["message"], tone: GameEvent["tone"]) => void;
  callForHelp: (fallen: Player) => void;
};
/** The helper only has to stay close. Walking away or falling breaks the help. */
export function offerHelp(helper: Player, fallen: Player) {
  if (fallen.condition !== "down" || fallen.helperId) return;
  fallen.helperId = helper.id;
}
function helperOf(fallen: Player, state: State) {
  const helper = fallen.helperId && playerById(state, fallen.helperId);
  if (!helper || !isUp(helper)) return null;
  return distance(helper.position, fallen.position) <= REVIVE_REACH
    ? helper
    : null;
}
function scatterBag({ inventory, position }: Player, state: State) {
  inventory.splice(0).forEach((kind, i) => {
    const offset = polar(0.7 + (i % 3) * 0.35, i * 2.4);
    state.drops.push({
      id: "D" + state.nextId++,
      position: { x: position.x + offset.x, z: position.z + offset.z },
      kind,
    });
  });
}
function updateFallen(fallen: Player, { state, dt, notify }: RecoveryTick) {
  if (helperOf(fallen, state)) {
    fallen.revival += dt;
    if (fallen.revival < REVIVE_SECONDS) return;
    revive(fallen);
    notify(`${fallen.name} vėl ant kojų.`, "success");
    return;
  }
  fallen.helperId = null;
  fallen.revival = 0;
  fallen.downTime = Math.max(0, fallen.downTime - dt);
  if (fallen.downTime > 0) return;
  fallen.condition = "out";
  fallen.selected = 0;
  scatterBag(fallen, state);
  notify(`${fallen.name} grįš auštant, jei degs laužas.`, "danger");
}
const hasDawned = ({ elapsed }: State, dt: number) =>
  dayFrom(elapsed) > dayFrom(elapsed - dt);
/**
 * Falling, help and return at dawn. Friends must still stand for all of these:
 * when nobody does, the game is over, just like for a single player.
 */
export function updateRecovery(tick: RecoveryTick) {
  const { state, dt, notify } = tick;
  const players = activePlayers(state);
  const hasFallen = (player: Player) => isUp(player) && player.hp <= 0;
  if (standingPlayers(state).every(hasFallen)) {
    state.dead = true;
    return;
  }
  for (const player of players.filter(hasFallen)) {
    knockDown(player);
    tick.callForHelp(player);
  }
  for (const player of players)
    if (player.condition === "down") updateFallen(player, tick);
  if (!hasDawned(state, dt) || !state.fuel) return;
  players.forEach((player, i) => {
    if (player.condition !== "out") return;
    returnAtDawn(player, i);
    notify(`${player.name} grįžo prie laužo.`, "success");
  });
}
