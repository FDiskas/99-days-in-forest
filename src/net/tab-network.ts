import { ConnectionError, type Link, type Network, type Room } from "./link";
import { createRoomCode } from "./room-code";
/** Connects tabs of one browser. Tests use it, because it needs no internet. */
type Envelope = {
  from: string;
  to: string;
  text?: string;
  isClosing?: boolean;
};
const HOST = "host";
const ANSWER_MILLISECONDS = 3000;
const nothing = () => {};
class TabLink implements Link {
  onText: (text: string) => void = nothing;
  onClose = nothing;
  private isOpen = true;
  constructor(
    private readonly channel: BroadcastChannel,
    private readonly ends: { own: string; other: string },
  ) {}
  receive({ text, isClosing }: Envelope) {
    if (text !== undefined) this.onText(text);
    if (!isClosing || !this.isOpen) return;
    this.isOpen = false;
    this.onClose();
  }
  send(text: string) {
    this.post({ text });
  }
  close() {
    this.post({ isClosing: true });
    this.isOpen = false;
  }
  private post(content: Pick<Envelope, "text" | "isClosing">) {
    if (!this.isOpen) return;
    const { own: from, other: to } = this.ends;
    this.channel.postMessage({ from, to, ...content } satisfies Envelope);
  }
}
const channelName = (code: string) => "forest99:room:" + code;
export const tabNetwork: Network = {
  async openRoom() {
    const code = createRoomCode();
    const channel = new BroadcastChannel(channelName(code));
    const links = new Map<string, TabLink>();
    const room: Room = {
      code,
      onGuest: nothing,
      close: () => channel.close(),
    };
    channel.onmessage = ({ data }: MessageEvent<Envelope>) => {
      if (data.to !== HOST) return;
      if (!links.has(data.from)) {
        const link = new TabLink(channel, { own: HOST, other: data.from });
        links.set(data.from, link);
        room.onGuest(link);
        link.send("");
      }
      links.get(data.from)!.receive(data);
    };
    return room;
  },
  joinRoom(code) {
    const channel = new BroadcastChannel(channelName(code));
    const own = crypto.randomUUID();
    const link = new TabLink(channel, { own, other: HOST });
    return new Promise((resolve, reject) => {
      const patience = setTimeout(() => {
        channel.close();
        reject(new ConnectionError("Tokio kambario nėra."));
      }, ANSWER_MILLISECONDS);
      channel.onmessage = ({ data }: MessageEvent<Envelope>) => {
        if (data.to !== own) return;
        clearTimeout(patience);
        resolve(link);
        link.receive(data);
      };
      link.send("");
    });
  },
};
