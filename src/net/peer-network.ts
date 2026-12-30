import { Peer, type DataConnection } from "peerjs";
import { ConnectionError, type Link, type Network, type Room } from "./link";
import { createRoomCode } from "./room-code";
/**
 * Connects browsers directly over WebRTC. The free public server of PeerJS only
 * introduces them to each other. It learns the room code and nothing about players.
 */
const ID_PREFIX = "f99d-";
const CONNECT_MILLISECONDS = 20000;
const CODE_ATTEMPTS = 3;
const NO_SERVER = "Nepavyko pasiekti jungimosi serverio. Patikrink internetą.";
const PROBLEMS: Record<string, string> = {
  "peer-unavailable": "Tokio kambario nėra. Patikrink kodą.",
  "browser-incompatible": "Ši naršyklė nepalaiko tiesioginio ryšio.",
};
const nothing = () => {};
const problemOf = ({ type }: { type: string }) =>
  new ConnectionError(PROBLEMS[type] ?? NO_SERVER);
class PeerLink implements Link {
  onText: (text: string) => void = nothing;
  onClose = nothing;
  private isOpen = true;
  constructor(
    private readonly connection: DataConnection,
    private readonly cleanUp: () => void = nothing,
  ) {
    connection.on("data", (data) => {
      if (typeof data === "string") this.onText(data);
    });
    connection.on("close", () => this.finish());
    connection.on("error", () => this.finish());
  }
  send(text: string) {
    if (this.isOpen && this.connection.open) void this.connection.send(text);
  }
  /** Waits for the last message to leave before the connection closes. */
  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.connection.close({ flush: true });
    this.cleanUp();
  }
  private finish() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.cleanUp();
    this.onClose();
  }
}
function openPeer(id?: string): Promise<Peer> {
  return new Promise((resolve, reject) => {
    const peer = id ? new Peer(id) : new Peer();
    peer.once("open", () => {
      peer.off("error");
      resolve(peer);
    });
    peer.once("error", (error) => {
      peer.destroy();
      reject(error);
    });
  });
}
const isTaken = (error: unknown) =>
  (error as { type?: string }).type === "unavailable-id";
async function openRoomPeer(attempts = CODE_ATTEMPTS): Promise<[string, Peer]> {
  const code = createRoomCode();
  try {
    return [code, await openPeer(ID_PREFIX + code)];
  } catch (error) {
    if (isTaken(error) && attempts > 1) return openRoomPeer(attempts - 1);
    throw problemOf(error as { type: string });
  }
}
const CLOSE_DELAY_MILLISECONDS = 1000;
export const peerNetwork: Network = {
  async openRoom() {
    const [code, peer] = await openRoomPeer();
    const room: Room = {
      code,
      onGuest: nothing,
      close: () => setTimeout(() => peer.destroy(), CLOSE_DELAY_MILLISECONDS),
    };
    // Running games do not need the server, but new friends do.
    peer.on("disconnected", () => {
      if (!peer.destroyed) peer.reconnect();
    });
    peer.on("error", nothing);
    peer.on("connection", (connection) =>
      connection.on("open", () => room.onGuest(new PeerLink(connection))),
    );
    return room;
  },
  async joinRoom(code) {
    const peer = await openPeer().catch((error: { type: string }) => {
      throw problemOf(error);
    });
    return new Promise((resolve, reject) => {
      const fail = (error: ConnectionError) => {
        clearTimeout(patience);
        peer.destroy();
        reject(error);
      };
      const patience = setTimeout(
        () =>
          fail(
            new ConnectionError(
              "Nepavyko sujungti kompiuterių. Tinklas gali blokuoti tiesioginį ryšį.",
            ),
          ),
        CONNECT_MILLISECONDS,
      );
      peer.on("error", (error) => fail(problemOf(error)));
      const connection = peer.connect(ID_PREFIX + code, { reliable: true });
      connection.once("open", () => {
        clearTimeout(patience);
        peer.off("error");
        peer.on("error", nothing);
        resolve(
          new PeerLink(connection, () =>
            setTimeout(() => peer.destroy(), CLOSE_DELAY_MILLISECONDS),
          ),
        );
      });
    });
  },
};
