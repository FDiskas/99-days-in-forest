import type { Simulation } from "../domain/simulation";
import type { Store } from "../domain/storage";
import { readDifficulty } from "../domain/rules";
import type { Difficulty, Look } from "../domain/types";
import { usesTabNetwork } from "../test-mode";
import { GuestSession } from "./guest-session";
import { HostSession } from "./host-session";
import type { Network, Room } from "./link";
import { cleanName, readLook } from "./protocol";
const NAME_KEY = "forest99:player-name";
const LOOK_KEY = "forest99:player-look";
const DIFFICULTY_KEY = "forest99:difficulty";
const SECRET_KEY = "forest99:player-key";
export type Session = HostSession | GuestSession;
/** The network code is large, so only shared games load it. */
const loadNetwork = async (): Promise<Network> =>
  usesTabNetwork
    ? (await import("./tab-network")).tabNetwork
    : (await import("./peer-network")).peerNetwork;
/** Private windows may refuse storage. The game then forgets the name afterwards. */
function remember(store: Store, key: string, value: string) {
  try {
    store.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}
function recall(store: Store, key: string) {
  try {
    return store.getItem(key) ?? "";
  } catch {
    return "";
  }
}
/** The connection of this computer to a shared game, if there is one. */
export class Party {
  session: Session | null = null;
  constructor(private readonly store: Store) {}
  get name() {
    return recall(this.store, NAME_KEY);
  }
  set name(name: string) {
    remember(this.store, NAME_KEY, cleanName(name));
  }
  /** The chosen main character. It also counts for games without friends. */
  get look() {
    return readLook(recall(this.store, LOOK_KEY));
  }
  set look(look: Look) {
    remember(this.store, LOOK_KEY, look);
  }
  /** The chosen difficulty of the next new forest. */
  get difficulty() {
    return readDifficulty(recall(this.store, DIFFICULTY_KEY));
  }

  set difficulty(difficulty: Difficulty) {
    remember(this.store, DIFFICULTY_KEY, difficulty);
  }

  get guest() {
    return this.session && !this.session.isHost
      ? (this.session as GuestSession)
      : null;
  }
  get host() {
    return this.session?.isHost ? (this.session as HostSession) : null;
  }
  async openRoom(): Promise<Room> {
    return (await loadNetwork()).openRoom();
  }
  startHosting(sim: Simulation, room: Room) {
    sim.state.player.name = this.name || "Šeimininkas";
    this.session = new HostSession(sim, room);
  }
  async join(code: string) {
    const link = await (await loadNetwork()).joinRoom(code);
    const session = await GuestSession.join(link, {
      name: this.name,
      look: this.look,
      key: this.secretKey(),
    });
    this.session = session;
    return session;
  }
  leave() {
    this.session?.close();
    this.session = null;
  }
  /** Lets the host recognise this browser when it comes back. */
  private secretKey() {
    const known = recall(this.store, SECRET_KEY);
    if (known) return known;
    const key = crypto.randomUUID();
    remember(this.store, SECRET_KEY, key);
    return key;
  }
}
