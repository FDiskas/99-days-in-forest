import type { Link, Room } from "../../src/net/link";
class LoopbackLink implements Link {
  onText: (text: string) => void = () => {};
  onClose = () => {};
  other: LoopbackLink | null = null;
  readonly sent: string[] = [];
  send(text: string) {
    this.sent.push(text);
    this.other?.onText(text);
  }
  close() {
    const { other } = this;
    this.other = null;
    if (!other) return;
    other.other = null;
    other.onClose();
  }
}
/** A room without a network: messages arrive at once. */
export function loopbackRoom() {
  const room: Room = { code: "TESTAS", onGuest: () => {}, close: () => {} };
  const connect = () => {
    const guestEnd = new LoopbackLink();
    const hostEnd = new LoopbackLink();
    guestEnd.other = hostEnd;
    hostEnd.other = guestEnd;
    room.onGuest(hostEnd);
    return guestEnd;
  };
  return { room, connect };
}
