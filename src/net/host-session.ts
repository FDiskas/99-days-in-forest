import { perform, type Action, type TargetRef } from "../domain/actions";
import { MAX_STAMINA } from "../domain/constants";
import { clamp, distance } from "../domain/math";
import { towerUnder } from "../domain/climbing";
import {
  FENCE_HEIGHT,
  fencingUnder,
  GRINDER,
  RADIO,
  TABLE,
  TOWER_HEIGHT,
} from "../domain/structures";
import {
  isUp,
  MAX_PLAYERS,
  placeAtCamp,
  playerById,
  shareTools,
} from "../domain/players";
import { createPlayer } from "../domain/rules";
import { strikingDistance, type Simulation } from "../domain/simulation";
import type { Cue, Player, Target, Vec2 } from "../domain/types";
import type { Link, Room } from "./link";
import {
  packEnemy,
  PROTOCOL_VERSION,
  readGuestMessage,
  WORLD_KEYS,
  type GuestMessage,
  type HostMessage,
  type Pose,
  type Snapshot,
  type WorldPart,
} from "./protocol";
import { SILENCE_LIMIT_SECONDS } from "./silence";
const SNAPSHOT_SECONDS = 1 / 15;
/** Creatures beyond this distance are invisible for the guest at any time of day. */
const ENEMY_RANGE = 150;
/** A guest acts on a picture that is a little old, so the host accepts a bit more. */
const LAG_REACH = 1.6;
const USUAL_REACH = 5.2;
/** Room for uneven ground under a tower or under a jump. */
const UNEVEN_GROUND = 1.5;
/** A jump from the ground or from the table. Enemies on the ground still reach it. */
const HIGHEST_JUMP = 1.7;
const LAG_COOLDOWN_SECONDS = 0.15;
type JoinRequest = Extract<GuestMessage, { type: "join" }>;
type Guest = {
  link: Link;
  /** Null until the guest has said who it is. */
  player: Player | null;
  silentSeconds: number;
  lastEventId: number;
  sentWorld: Partial<Record<(typeof WORLD_KEYS)[number], string>>;
};
/** Runs on the computer that owns the world. It alone decides what happens. */
export class HostSession {
  readonly isHost = true;
  private readonly guests = new Set<Guest>();
  private untilSnapshot = 0;
  constructor(
    private readonly sim: Simulation,
    private readonly room: Room,
  ) {
    room.onGuest = (link) => this.greet(link);
  }
  get code() {
    return this.room.code;
  }
  update(dt: number) {
    for (const guest of this.guests) {
      guest.silentSeconds += dt;
      if (guest.silentSeconds > SILENCE_LIMIT_SECONDS) this.part(guest);
    }
    this.untilSnapshot -= dt;
    if (this.untilSnapshot > 0) return;
    this.untilSnapshot = SNAPSHOT_SECONDS;
    this.sendSnapshots();
  }
  /** Sounds and blows go out at once. A guest already saw its own swing. */
  relay(cues: Cue[]) {
    for (const guest of this.guests) {
      const { player } = guest;
      if (!player) continue;
      const news = cues.filter(
        (cue) => cue.kind !== "swing" || cue.playerId !== player.id,
      );
      if (news.length) this.send(guest, { type: "cues", cues: news });
    }
  }
  close() {
    this.sendSnapshots();
    for (const guest of this.guests) {
      this.send(guest, { type: "close" });
      if (guest.player) guest.player.isConnected = false;
      guest.link.close();
    }
    this.guests.clear();
    this.room.close();
  }
  private greet(link: Link) {
    const guest: Guest = {
      link,
      player: null,
      silentSeconds: 0,
      lastEventId: this.sim.events.at(-1)?.id ?? 0,
      sentWorld: {},
    };
    this.guests.add(guest);
    link.onText = (text) => this.receive(guest, text);
    link.onClose = () => this.part(guest);
  }
  private receive(guest: Guest, text: string) {
    guest.silentSeconds = 0;
    const message = readGuestMessage(text);
    if (!message) return;
    if (message.type === "join") {
      if (!guest.player) this.admit(guest, message);
      return;
    }
    const { player } = guest;
    if (!player) return;
    if (message.type === "pose") this.applyPose(player, message.pose);
    else if (message.type === "act") this.act(player, message.action);
    else if (message.type === "say") this.sim.say(message.text, player);
    else this.part(guest);
  }
  private admit(guest: Guest, request: JoinRequest) {
    const { companions } = this.sim.state;
    if (request.version !== PROTOCOL_VERSION) {
      this.refuse(guest, "version");
      return;
    }
    if (companions.filter((c) => c.isConnected).length >= MAX_PLAYERS - 1) {
      this.refuse(guest, "full");
      return;
    }
    const player = this.bodyFor(request);
    guest.player = player;
    this.send(guest, {
      type: "welcome",
      playerId: player.id,
      seed: this.sim.state.seed,
      snapshot: this.snapshotFor(guest, player),
    });
    this.sim.emit(`${player.name} prisijungė.`, "success");
  }
  private refuse(guest: Guest, reason: "full" | "version") {
    this.send(guest, { type: "refuse", reason });
    this.guests.delete(guest);
  }
  /** The secret key gives a returning guest the old body with its bag. */
  private bodyFor({ key, name, look }: JoinRequest): Player {
    const { state } = this.sim;
    const known = state.companions.find((c) => c.id === state.guestKeys[key]);
    if (known && !known.isConnected) {
      known.isConnected = true;
      known.name = name || known.name;
      known.look = look;
      shareTools(state.player, known);
      if (isUp(known)) placeAtCamp(known, state.companions.indexOf(known) + 1);
      return known;
    }
    const id = "P" + (state.companions.length + 2);
    const player = createPlayer(id, name || `Žaidėjas ${id.slice(1)}`);
    player.look = look;
    shareTools(state.player, player);
    state.companions.push(player);
    if (!known) state.guestKeys[key] = id;
    placeAtCamp(player, state.companions.length);
    return player;
  }
  private part(guest: Guest) {
    if (!this.guests.delete(guest)) return;
    guest.link.close();
    if (!guest.player) return;
    guest.player.isConnected = false;
    this.sim.emit(`${guest.player.name} išėjo.`);
  }
  private applyPose(player: Player, pose: Pose) {
    if (pose.placements !== player.placements || player.condition === "down")
      return;
    this.sim.move(
      { ...pose.position, altitude: this.altitudeOf(pose) },
      player,
    );
    player.yaw = pose.yaw;
    player.pitch = pose.pitch;
    player.stamina = clamp(pose.stamina, 0, MAX_STAMINA);
    player.exhausted = pose.exhausted;
    player.isCrouching = pose.isCrouching;
    player.slot = pose.slot;
    player.selected = clamp(
      pose.selected,
      0,
      Math.max(0, player.inventory.length - 1),
    );
  }
  /** Only a tower or a fence lifts a player higher than a jump, whatever the guest says. */
  private altitudeOf(pose: Pose) {
    return clamp(pose.altitude, 0, this.highestAt(pose));
  }
  private highestAt(pose: Pose) {
    const { state } = this.sim;
    if (towerUnder(pose, state)) return TOWER_HEIGHT + UNEVEN_GROUND;
    if (fencingUnder(pose.position, state)) return FENCE_HEIGHT + UNEVEN_GROUND;
    return HIGHEST_JUMP;
  }
  private act(player: Player, { target, ...request }: Action) {
    const isBlow = request.kind === "attack" || request.kind === "throw";
    if (isBlow && player.attackCooldown < LAG_COOLDOWN_SECONDS)
      player.attackCooldown = 0;
    const found = target ? this.find(target, player) : null;
    perform(this.sim, { ...request, target: found }, player);
  }
  /** Finds what the guest pointed at, unless it is gone or out of reach. */
  private find(ref: TargetRef, player: Player): Target | null {
    const target = this.lookUp(ref);
    if (!target) return null;
    const { position, reach } = this.placeOf(target, player);
    return distance(position, player.position) <= reach + LAG_REACH
      ? target
      : null;
  }
  private lookUp(ref: TargetRef): Target | null {
    const { sim } = this;
    if (!("id" in ref)) return { kind: ref.kind };
    const isWanted = ({ id }: { id: string }) => id === ref.id;
    switch (ref.kind) {
      case "tree": {
        const tree = sim.world.trees.find(isWanted);
        return tree ? { kind: "tree", tree } : null;
      }
      case "resource": {
        const resource = sim.activeResources.find(isWanted);
        return resource ? { kind: "resource", resource } : null;
      }
      case "chest": {
        const chest = sim.world.chests.find(isWanted);
        return chest ? { kind: "chest", chest } : null;
      }
      case "enemy": {
        const enemy = sim.state.enemies.find((e) => isWanted(e) && e.hp > 0);
        return enemy ? { kind: "enemy", enemy } : null;
      }
      case "structure": {
        const structure = sim.state.structures.find(isWanted);
        return structure ? { kind: "structure", structure } : null;
      }
      case "crate": {
        const crate = sim.state.crates.find(isWanted);
        return crate ? { kind: "crate", crate } : null;
      }
      case "companion": {
        const player = playerById(sim.state, ref.id);
        return player ? { kind: "companion", player } : null;
      }
    }
  }
  private placeOf(
    target: Target,
    { slot }: Player,
  ): { position: Vec2; reach: number } {
    const reach = USUAL_REACH;
    switch (target.kind) {
      case "fire":
        return { position: { x: 0, z: 0 }, reach };
      case "table":
        return { position: TABLE.position, reach };
      case "grinder":
        return { position: GRINDER.position, reach };
      case "radio":
        return { position: RADIO.position, reach };
      case "structure":
        return { position: target.structure.position, reach };
      case "crate":
        return { position: target.crate.position, reach };
      case "tree":
        return { position: target.tree.position, reach };
      case "resource":
        return { position: target.resource.position, reach };
      case "chest":
        return { position: target.chest.position, reach };
      case "companion":
        return { position: target.player.position, reach };
      case "enemy":
        return {
          position: target.enemy.position,
          reach: strikingDistance(target.enemy, slot),
        };
    }
  }
  private sendSnapshots() {
    for (const guest of this.guests)
      if (guest.player)
        this.send(guest, {
          type: "snapshot",
          snapshot: this.snapshotFor(guest, guest.player),
        });
  }
  private snapshotFor(guest: Guest, player: Player): Snapshot {
    const { state, events } = this.sim;
    const news = events.filter(
      ({ id, playerId }) =>
        id > guest.lastEventId && (!playerId || playerId === player.id),
    );
    guest.lastEventId = events.at(-1)?.id ?? guest.lastEventId;
    return {
      elapsed: state.elapsed,
      fuel: state.fuel,
      dead: state.dead,
      players: [state.player, ...state.companions.filter((c) => c.isConnected)],
      enemies: state.enemies
        .filter((e) => distance(e.position, player.position) < ENEMY_RANGE)
        .map(packEnemy),
      missiles: state.missiles,
      world: this.changedWorld(guest),
      events: news,
    };
  }
  private changedWorld({ sentWorld }: Guest): WorldPart {
    const changes = WORLD_KEYS.flatMap((key) => {
      const value = this.sim.state[key];
      const text = JSON.stringify(value);
      if (sentWorld[key] === text) return [];
      sentWorld[key] = text;
      return [[key, value]];
    });
    return Object.fromEntries(changes) as WorldPart;
  }
  private send({ link }: Guest, message: HostMessage) {
    link.send(JSON.stringify(message));
  }
}
