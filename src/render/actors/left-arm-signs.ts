import { MathUtils, Vector3 } from "three";
import type { Gesture } from "../../domain/types";
/** What the left arm does on its own for a moment. */
export type Sign = Gesture | "throw";
export type SignMoment = { sign: Sign; since: number };
const { smoothstep } = MathUtils;
const RAISE_SECONDS = 0.16;
const LOWER_SECONDS = 0.3;
const RELEASE_SECONDS = 0.14;
const SIGN_SECONDS: Record<Sign, number> = {
  wave: 1.9,
  point: 2.2,
  throw: 0.55,
};
/** The way of the left hand through a sign. */
export type HandPaths = Record<Sign, (since: number, pitch: number) => Vector3>;
/** The sideways swing of a waving hand: -1 to 1. */
const waveSwing = (since: number) => Math.sin(since * 11);
/** 0 with the arm drawn back, 1 when the hand lets the spear go. */
const released = (since: number) => smoothstep(since, 0, RELEASE_SECONDS);
/** Points are metres from the middle between the shoulders: +X left, +Y up, +Z front. */
const BODY_PATHS: HandPaths = {
  wave: (since) => new Vector3(0.36 + waveSwing(since) * 0.13, 0.4, 0.22),
  point: (_, pitch) =>
    new Vector3(0.1, 0.02 + Math.sin(pitch) * 0.5, 0.52 * Math.cos(pitch)),
  throw: (since) =>
    new Vector3(0.34, 0.3, -0.12).lerp(
      new Vector3(0.12, 0.02, 0.54),
      released(since),
    ),
};
/** The same signs in front of the own eyes. Points are metres from the eyes. */
export const VIEW_PATHS: HandPaths = {
  wave: (since) => new Vector3(0.27 + waveSwing(since) * 0.09, -0.1, 0.56),
  point: () => new Vector3(0.11, -0.17, 0.62),
  throw: (since) =>
    new Vector3(0.36, 0.02, 0.24).lerp(
      new Vector3(0.08, -0.16, 0.66),
      released(since),
    ),
};
export const NO_SIGN: SignMoment = { sign: "wave", since: Infinity };
/** Where the left hand goes, and how much of the arm obeys: 0 to 1. */
export function signAt(
  { sign, since }: SignMoment,
  pitch: number,
  paths: HandPaths = BODY_PATHS,
) {
  const seconds = SIGN_SECONDS[sign];
  if (since >= seconds) return null;
  const raise = sign === "throw" ? 0.05 : RAISE_SECONDS;
  const share =
    smoothstep(since, 0, raise) *
    (1 - smoothstep(since, seconds - LOWER_SECONDS, seconds));
  return { hand: paths[sign](since, pitch), share };
}
