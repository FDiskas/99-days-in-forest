import { CONFIG } from "../config";
import { angleTo, distance, headingLabel } from "./math";
import type { Enemy, Structure, State, Vec2, WorkSound } from "./types";
const { trapReach, trapBites, trapDamage, bellReach, bellPauseSeconds } =
  CONFIG.structures;
/** Who has just been bitten has this long to leave the trap. */
const SPARED_SECONDS = 2.5;
const HUNTING: ReadonlySet<Enemy["mode"]> = new Set([
  "attack",
  "raid",
  "track",
  "prowl",
]);
export type DeviceVoice = {
  hurt: (enemy: Enemy, damage: number) => void;
  warn: (message: string) => void;
  sound: (work: WorkSound, position: Vec2) => void;
};
/** Traps and alarm bells work by themselves. */
export class Devices {
  /** Until when an enemy is spared. A loaded game may forget this. */
  private readonly spared = new Map<string, number>();
  private readonly quietUntil = new Map<string, number>();
  constructor(private readonly voice: DeviceVoice) {}
  update(state: State) {
    const living = state.enemies.filter(({ hp }) => hp > 0);
    for (const structure of state.structures) {
      if (structure.kind === "trap") this.snap(structure, living, state);
      if (structure.kind === "bell") this.ring(structure, living, state);
    }
  }
  private snap(trap: Structure, enemies: Enemy[], state: State) {
    const victim = enemies.find(
      ({ id, altitude, position }) =>
        !altitude &&
        distance(position, trap.position) < trapReach &&
        (this.spared.get(id) ?? 0) <= state.elapsed,
    );
    if (!victim) return;
    this.spared.set(victim.id, state.elapsed + SPARED_SECONDS);
    const bites = (trap.bites ?? 0) + 1;
    state.structures = state.structures.flatMap((other) => {
      if (other !== trap) return [other];
      return bites < trapBites ? [{ ...trap, bites }] : [];
    });
    this.voice.sound("trap", trap.position);
    this.voice.hurt(victim, trapDamage);
  }
  private ring(bell: Structure, enemies: Enemy[], { elapsed }: State) {
    if ((this.quietUntil.get(bell.id) ?? 0) > elapsed) return;
    const guest = enemies.find(
      ({ mode, position }) =>
        HUNTING.has(mode) && distance(position, bell.position) < bellReach,
    );
    if (!guest) return;
    this.quietUntil.set(bell.id, elapsed + bellPauseSeconds);
    const side = headingLabel(angleTo(bell.position, guest.position));
    this.voice.sound("bell", bell.position);
    this.voice.warn(`Varpas skamba! Priešai artėja, kryptis ${side}.`);
  }
}
