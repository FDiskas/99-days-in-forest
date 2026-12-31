/** The trunk cracks and leans for this long before it goes over. */
const CRACK_SECONDS = 0.5;
const CRACK_ANGLE = 0.05;
/** Seconds from the last blow to the hit on the ground. */
export const FALL_SECONDS = 1.7;
/** The lying tree stays for a moment and then sinks into the ground. */
const LIE_SECONDS = 1.3;
const SINK_SECONDS = 0.9;
export const GONE_SECONDS = FALL_SECONDS + LIE_SECONDS + SINK_SECONDS;
const BOUNCE_ANGLE = 0.045;
const BOUNCE_PACE = 11;
const BOUNCE_DECAY = 4.5;
/** A heavy top falls faster and faster. */
const ACCELERATION = 2.7;
const share = (time: number, from: number, length: number) =>
  Math.min(1, Math.max(0, (time - from) / length));
/** Radians by which a tree leans this many seconds after the last blow. */
export function leanAfter(seconds: number, lying: number) {
  const crack = CRACK_ANGLE * Math.sqrt(share(seconds, 0, CRACK_SECONDS));
  const fall = share(seconds, CRACK_SECONDS, FALL_SECONDS - CRACK_SECONDS);
  const lean = crack + (lying - CRACK_ANGLE) * fall ** ACCELERATION;
  const sinceHit = seconds - FALL_SECONDS;
  if (sinceHit <= 0) return lean;
  const bounce = Math.abs(Math.sin(sinceHit * BOUNCE_PACE));
  return lean - BOUNCE_ANGLE * bounce * Math.exp(-sinceHit * BOUNCE_DECAY);
}
/** 0 while the tree lies on the ground, 1 when nothing of it is left. */
export const sinkAfter = (seconds: number) =>
  share(seconds, FALL_SECONDS + LIE_SECONDS, SINK_SECONDS);
