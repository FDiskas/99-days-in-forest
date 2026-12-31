import { angleDelta } from "../domain/math";
import { flyMissiles } from "../domain/missiles";
import { createState } from "../domain/rules";
import { Simulation } from "../domain/simulation";
import type { Enemy, Player, State, Vec2 } from "../domain/types";
import { unpackEnemy, type Snapshot } from "./protocol";
/** Longer than the time between snapshots, so that movement never stops between them. */
const GLIDE_SECONDS = 0.1;
/** Creatures that jump further than this were moved by the rules. */
const LONGEST_GLIDE = 6;
type Body = { id: string; position: Vec2; heading: number };
type Glide = { from: Body; to: Body; age: number };
/** Moves bodies evenly from one snapshot to the next. */
class Glider {
  private readonly glides = new Map<string, Glide>();
  aim(shown: Body | undefined, to: Body) {
    const isJump =
      !shown ||
      Math.hypot(
        shown.position.x - to.position.x,
        shown.position.z - to.position.z,
      ) > LONGEST_GLIDE;
    this.glides.set(to.id, { from: isJump ? to : shown, to, age: 0 });
  }
  keepOnly(ids: Set<string>) {
    for (const id of this.glides.keys())
      if (!ids.has(id)) this.glides.delete(id);
  }
  advance(dt: number) {
    for (const glide of this.glides.values()) glide.age += dt;
  }
  bodyOf(id: string): Omit<Body, "id"> | null {
    const glide = this.glides.get(id);
    if (!glide) return null;
    const { from, to, age } = glide;
    const share = Math.min(1, age / GLIDE_SECONDS);
    return {
      position: {
        x: from.position.x + (to.position.x - from.position.x) * share,
        z: from.position.z + (to.position.z - from.position.z) * share,
      },
      heading: from.heading + angleDelta(to.heading, from.heading) * share,
    };
  }
}
const bodyOfEnemy = ({ id, position, heading }: Enemy): Body => ({
  id,
  position,
  heading,
});
const bodyOfPlayer = ({ id, position, yaw }: Player): Body => ({
  id,
  position,
  heading: yaw,
});
/** What the guest decides alone, and the host only repeats back to it. */
const ownChoices = ({
  position,
  altitude,
  kit,
  yaw,
  pitch,
  stamina,
  exhausted,
  isCrouching,
  slot,
  selected,
  thirdPerson,
  attackCooldown,
}: Player) => ({
  position,
  altitude,
  kit,
  yaw,
  pitch,
  stamina,
  exhausted,
  isCrouching,
  slot,
  selected,
  thirdPerson,
  attackCooldown,
});
/** The world of a guest: a copy that follows the snapshots of the host. */
export class Replica {
  readonly sim: Simulation;
  private readonly glider = new Glider();
  constructor(
    private readonly playerId: string,
    seed: number,
    snapshot: Snapshot,
  ) {
    const state: State = { ...createState(seed), enemies: [] };
    state.player = this.own(snapshot);
    this.sim = new Simulation(seed, state);
    this.apply(snapshot);
  }
  /** Returns true when the rules moved the guest's own player. */
  apply(snapshot: Snapshot) {
    const { state } = this.sim;
    const { elapsed, fuel, dead, world, events, missiles } = snapshot;
    Object.assign(state, world, { elapsed, fuel, dead, missiles });
    this.sim.remember(events);
    this.applyEnemies(snapshot);
    this.applyCompanions(snapshot);
    const own = this.own(snapshot);
    const isMoved = own.placements !== state.player.placements;
    Object.assign(state.player, own, isMoved ? {} : ownChoices(state.player));
    state.player.selected = Math.max(
      0,
      Math.min(state.player.selected, own.inventory.length - 1),
    );
    return isMoved;
  }
  advance(dt: number) {
    this.sim.drift(dt);
    this.glider.advance(dt);
    const { enemies, companions, missiles } = this.sim.state;
    flyMissiles(missiles, dt);
    for (const enemy of enemies)
      Object.assign(enemy, this.glider.bodyOf(enemy.id));
    for (const companion of companions) {
      const body = this.glider.bodyOf(companion.id);
      if (!body) continue;
      companion.position = body.position;
      companion.yaw = body.heading;
    }
  }
  private own({ players }: Snapshot) {
    const own = players.find(({ id }) => id === this.playerId);
    if (!own) throw new Error("The host sent no body for this player.");
    return own;
  }
  private applyEnemies({ enemies: tuples }: Snapshot) {
    const { state } = this.sim;
    const shown = new Map(state.enemies.map((enemy) => [enemy.id, enemy]));
    const enemies = tuples.map(unpackEnemy);
    for (const enemy of enemies) {
      const old = shown.get(enemy.id);
      this.glider.aim(old && bodyOfEnemy(old), bodyOfEnemy(enemy));
    }
    state.enemies = enemies.map((enemy) => ({
      ...enemy,
      ...this.glider.bodyOf(enemy.id),
    }));
  }
  private applyCompanions({ players, enemies }: Snapshot) {
    const { state } = this.sim;
    const friends = players.filter(({ id }) => id !== this.playerId);
    state.companions = friends.map((friend) => {
      const old = state.companions.find(({ id }) => id === friend.id);
      this.glider.aim(old && bodyOfPlayer(old), bodyOfPlayer(friend));
      const { position, heading } = this.glider.bodyOf(friend.id)!;
      return { ...friend, position, yaw: heading };
    });
    this.glider.keepOnly(
      new Set([...friends.map(({ id }) => id), ...enemies.map(([id]) => id)]),
    );
  }
}
