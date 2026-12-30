/** No letters or digits that look alike, so that a code can be read out loud. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
export function createRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}
export const cleanRoomCode = (text: string) =>
  text.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const isRoomCode = (code: string) =>
  code.length === CODE_LENGTH &&
  [...code].every((letter) => ALPHABET.includes(letter));
