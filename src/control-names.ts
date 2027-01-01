/**
 * The rules and the labels name a command, for example `{interact}`, and never a key.
 * A shared game needs this: the host can have a keyboard while a guest has a phone.
 */
const KEY_NAMES = {
  interact: "E",
  fire: "E / Q",
  feed: "Q",
  drop: "G",
  next: "R",
  dismantle: "X",
  axe: "1",
  build: "4",
  click: "Pelė",
  attack: "pelę",
  place: "pele",
  throw: "T",
  climb: "W prie kopėčių – lipti",
};
/** The keys of the number row from left to right. The first ones also choose a tool. */
export const NUMBER_KEYS = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((digit) => ({
    code: `Digit${digit}`,
    label: String(digit),
  })),
  { code: "Minus", label: "-" },
];
type Command = keyof typeof KEY_NAMES;
const TOUCH_NAMES: Record<Command, string> = {
  interact: "veiksmo mygtuką",
  fire: "„Į laužą“",
  feed: "„Į laužą“",
  drop: "„Išmesti“",
  next: "Maišo langelis",
  dismantle: "„Ardyti“",
  axe: "pirmas langelis",
  build: "statybos langelį",
  click: "didysis mygtukas",
  attack: "didįjį mygtuką",
  place: "didžiuoju mygtuku",
  throw: "„Mesti“",
  climb: "Prie kopėčių eik pirmyn – lipsi",
};
const COMMAND = /\{(\w+)\}/g;
/** A command before or after a dot only repeats what a button on the screen already says. */
const PROMPT = /\{(?!climb)\w+\} · | · \{(?!climb)\w+\}(?: · [^·]+)?$/g;
const nameFrom =
  (names: Record<string, string>) => (token: string, command: string) =>
    names[command] ?? token;
export const nameKeys = (text: string) =>
  text.replace(COMMAND, nameFrom(KEY_NAMES));
export const nameTouchButtons = (text: string) =>
  text.replace(PROMPT, "").replace(COMMAND, nameFrom(TOUCH_NAMES));
