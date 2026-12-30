import { rng } from "../src/domain/math";
import { curve, mix, burst, normalize, SAMPLE_RATE } from "./synth";
const TAU = Math.PI * 2;
const STORM_SECONDS = 9;
/** The end of the loop melts into its beginning during this time. */
const SEAM_SECONDS = 1.5;
const STORM_SEED = 733;
const STORM_PEAK = 0.6;
const CREAK_SECONDS = 0.55;
const CREAK_SEED = 741;
const CREAK_PEAK = 0.42;
/** Wind that howls in slow gusts over the hiss of rain. */
export function createStorm() {
  const random = rng(STORM_SEED);
  const length = Math.round(STORM_SECONDS * SAMPLE_RATE);
  const seam = Math.round(SEAM_SECONDS * SAMPLE_RATE);
  let low = 0,
    band = 0,
    smooth = 0;
  const raw = new Float32Array(length + seam).map((_, i) => {
    const turn = ((i % length) / length) * TAU;
    const gust = 0.55 + 0.28 * Math.sin(turn * 2) + 0.17 * Math.sin(turn * 5);
    const noise = random() * 2 - 1;
    // A resonant filter whose pitch rises with the gust makes the howl.
    const pitch = 2 * Math.sin((Math.PI * (170 + 330 * gust)) / SAMPLE_RATE);
    low += pitch * band;
    band += pitch * (noise - low - 0.16 * band);
    smooth += (noise - smooth) * 0.35;
    const drops = (noise - smooth) * 0.2;
    return band * 0.5 * gust ** 1.5 + low * 0.35 * gust + drops;
  });
  const loop = raw.slice(0, length).map((sample, i) => {
    if (i >= seam) return sample;
    const share = i / seam;
    return sample * Math.sqrt(share) + raw[length + i]! * Math.sqrt(1 - share);
  });
  return normalize(loop, STORM_PEAK);
}
/** Dry hinges that stick and slip, and the thump of heavy wood. */
export function createGateCreak() {
  const random = rng(CREAK_SEED);
  const pitch = curve([0, 210], [0.35, 330], [0.7, 270], [1, 190]);
  const loudness = curve([0, 0], [0.1, 0.8], [0.6, 1], [0.9, 0.3], [1, 0]);
  let phase = 0;
  const hinges = new Float32Array(Math.round(CREAK_SECONDS * SAMPLE_RATE)).map(
    (_, i, all) => {
      const progress = i / all.length;
      phase += (pitch(progress) * (0.85 + random() * 0.3)) / SAMPLE_RATE;
      const slip = (phase % 1) ** 3;
      const stick = 0.5 + 0.5 * Math.sin(progress * TAU * 9);
      return (
        (slip - 0.25 + 0.3 * Math.sin(phase * TAU * 3.02)) *
        stick *
        loudness(progress)
      );
    },
  );
  const thump = burst({
    seconds: 0.22,
    seed: CREAK_SEED + 1,
    brightness: 0.12,
    decay: 22,
    thumpHz: 95,
  });
  return normalize(
    mix({ at: 0, samples: hinges }, { at: 0.42, samples: thump }),
    CREAK_PEAK,
  );
}
