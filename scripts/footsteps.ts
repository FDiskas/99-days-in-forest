import { rng } from "../src/domain/math";
import { burst, mix, normalize } from "./synth";
export const FOOTSTEP_SEEDS = [401, 402, 403, 404];
const PEAK = 0.6;
const LEAVES = 22;
const ROLL_SECONDS = 0.2;
/** A boot on the forest floor: heel, sole, and dry leaves that crackle under both. */
export function createFootstep(seed: number) {
  const random = rng(seed);
  const between = (min: number, max: number) => min + random() * (max - min);
  const scaled = (samples: Float32Array, volume: number) =>
    samples.map((sample) => sample * volume);
  const heel = burst({
    seconds: 0.2,
    seed,
    brightness: 0.09,
    decay: 24,
    thumpHz: between(58, 74),
  });
  const sole = burst({
    seconds: 0.24,
    seed: seed + 50,
    brightness: 0.16,
    decay: 20,
    thumpHz: between(80, 100),
  });
  const leaves = Array.from({ length: LEAVES }, (_, i) => ({
    at: 0.01 + ROLL_SECONDS * random() ** 1.3,
    samples: scaled(
      burst({
        seconds: 0.05,
        seed: seed * 100 + i,
        brightness: between(0.45, 0.95),
        decay: between(70, 190),
        thumpHz: 0,
      }),
      between(0.05, 0.34),
    ),
  }));
  return normalize(
    mix(
      { at: 0, samples: heel },
      { at: between(0.085, 0.12), samples: scaled(sole, 0.55) },
      ...leaves,
    ),
    PEAK,
  );
}
