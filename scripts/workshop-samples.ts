import { rng } from "../src/domain/math";
import { burst, curve, mix, normalize, SAMPLE_RATE } from "./synth";
const PEAK = 0.6;
const SAW_SECONDS = 1.1;
const SAW_SEED = 511;
const TAU = Math.PI * 2;
/** A blade that speeds up, bites into a log with a lower whine, and runs out. */
export function createSawing() {
  const random = rng(SAW_SEED);
  const pitch = curve([0, 180], [0.15, 520], [0.3, 410], [0.75, 430], [1, 240]);
  const loudness = curve([0, 0], [0.12, 0.5], [0.3, 1], [0.75, 0.9], [1, 0]);
  const samples = new Float32Array(Math.round(SAW_SECONDS * SAMPLE_RATE));
  let phase = 0,
    dust = 0;
  return normalize(
    samples.map((_, i) => {
      const progress = i / samples.length;
      phase += pitch(progress) / SAMPLE_RATE;
      dust += (random() * 2 - 1 - dust) * 0.45;
      const teeth = 0.6 + 0.4 * Math.sin(phase * TAU * 0.11);
      const whine =
        Math.sin(phase * TAU) * 0.35 + Math.sin(phase * TAU * 2.98) * 0.18;
      return (whine + dust * 0.9 * teeth) * loudness(progress);
    }),
    PEAK,
  );
}
/** Two blows of a hammer on a wooden plank. */
export function createHammering() {
  const blow = (seed: number, thumpHz: number) =>
    burst({ seconds: 0.2, seed, brightness: 0.35, decay: 30, thumpHz });
  return normalize(
    mix(
      { at: 0, samples: blow(521, 170) },
      { at: 0.19, samples: blow(522, 195) },
    ),
    PEAK,
  );
}
