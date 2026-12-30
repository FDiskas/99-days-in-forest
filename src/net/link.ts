/** One connection to one other player. It delivers texts in order. */
export interface Link {
  send(text: string): void;
  close(): void;
  onText: (text: string) => void;
  onClose: () => void;
}
/** An open door: friends who know the code arrive here. */
export interface Room {
  readonly code: string;
  onGuest: (link: Link) => void;
  close(): void;
}
export interface Network {
  openRoom(): Promise<Room>;
  joinRoom(code: string): Promise<Link>;
}
export class ConnectionError extends Error {}
