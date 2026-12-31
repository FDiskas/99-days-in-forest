import type { Action } from "../domain/actions";
import type { Cue, Look } from "../domain/types";
import { ConnectionError, type Link } from "./link";
import {
  PROTOCOL_VERSION,
  readHostMessage,
  type GuestMessage,
  type HostMessage,
  type RefusalReason,
  type Snapshot,
} from "./protocol";
import { Replica } from "./replica";
import { SILENCE_LIMIT_SECONDS } from "./silence";
const POSE_SECONDS = 1 / 20;
const REFUSALS: Record<RefusalReason, string> = {
  full: "Kambarys pilnas: žaidžia jau keturi.",
  version: "Žaidimo versijos skiriasi. Abu perkraukite puslapį.",
};
export type GuestIdentity = { name: string; look: Look; key: string };
/** Runs on the computer of a friend. It shows the host's world and asks for actions. */
export class GuestSession {
  readonly isHost = false;
  onEnd: () => void = () => {};
  private readonly replica: Replica;
  private snapshots: Snapshot[] = [];
  private cues: Cue[] = [];
  private untilPose = 0;
  private silentSeconds = 0;
  private hasEnded = false;
  private constructor(
    private readonly link: Link,
    welcome: Extract<HostMessage, { type: "welcome" }>,
  ) {
    this.replica = new Replica(
      welcome.playerId,
      welcome.seed,
      welcome.snapshot,
    );
    link.onText = (text) => this.receive(text);
    link.onClose = () => this.end();
  }
  static join(
    link: Link,
    { name, look, key }: GuestIdentity,
  ): Promise<GuestSession> {
    return new Promise((resolve, reject) => {
      const fail = (reason: string) => {
        clearTimeout(patience);
        link.close();
        reject(new ConnectionError(reason));
      };
      const patience = setTimeout(
        () => fail("Kambarys neatsako."),
        SILENCE_LIMIT_SECONDS * 1000,
      );
      link.onClose = () => fail("Ryšys nutrūko.");
      link.onText = (text) => {
        const message = readHostMessage(text);
        if (message?.type === "refuse") fail(REFUSALS[message.reason]);
        if (message?.type !== "welcome") return;
        clearTimeout(patience);
        resolve(new GuestSession(link, message));
      };
      const hello: GuestMessage = {
        type: "join",
        version: PROTOCOL_VERSION,
        name,
        look,
        key,
      };
      link.send(JSON.stringify(hello));
    });
  }
  get sim() {
    return this.replica.sim;
  }
  act(action: Action) {
    this.sendPose();
    this.send({ type: "act", action });
  }
  say(text: string) {
    this.send({ type: "say", text });
  }
  /** Follows the host. Returns true when the rules moved this player. */
  update(dt: number) {
    const isMoved = this.applySnapshots();
    this.replica.advance(dt);
    this.untilPose -= dt;
    if (this.untilPose <= 0) this.sendPose();
    this.silentSeconds += dt;
    if (this.silentSeconds > SILENCE_LIMIT_SECONDS) this.end();
    return isMoved;
  }
  private applySnapshots() {
    let isMoved = false;
    for (const snapshot of this.snapshots.splice(0))
      isMoved = this.replica.apply(snapshot) || isMoved;
    return isMoved;
  }
  takeCues() {
    return this.cues.splice(0);
  }
  close() {
    this.hasEnded = true;
    this.send({ type: "leave" });
    this.link.close();
  }
  private receive(text: string) {
    this.silentSeconds = 0;
    const message = readHostMessage(text);
    if (message?.type === "snapshot") this.snapshots.push(message.snapshot);
    else if (message?.type === "cues") this.cues.push(...message.cues);
    else if (message?.type === "close") this.end();
  }
  private sendPose() {
    this.untilPose = POSE_SECONDS;
    const {
      position,
      altitude,
      yaw,
      pitch,
      stamina,
      exhausted,
      isCrouching,
      slot,
      selected,
      placements,
    } = this.sim.state.player;
    this.send({
      type: "pose",
      pose: {
        position,
        altitude,
        yaw,
        pitch,
        stamina,
        exhausted,
        isCrouching,
        slot,
        selected,
        placements,
      },
    });
  }
  private send(message: GuestMessage) {
    this.link.send(JSON.stringify(message));
  }
  private end() {
    if (this.hasEnded) return;
    this.hasEnded = true;
    this.link.close();
    this.applySnapshots();
    this.onEnd();
  }
}
