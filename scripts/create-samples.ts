import { mkdir } from "node:fs/promises";
import { rng } from "../src/domain/math";
import { creatureSamples, createCreatureSample } from "./creature-samples";
import { SAMPLE_RATE, wav } from "./synth";
type Kind = "fire" | "day" | "night" | "dread" | "step";
function create(kind: Kind, length: number, seed: number) {
  const random = rng(seed),
    samples = new Float32Array(length * SAMPLE_RATE);
  let low = 0,
    mid = 0,
    crackle = 0;
  const birdEvents = Array.from({ length: 24 }, () => ({
    start: random() * length,
    freq: 1400 + random() * 2200,
    duration: 0.12 + random() * 0.19,
  }));
  for (let i = 0; i < samples.length; i++) {
    const t = i / SAMPLE_RATE,
      white = random() * 2 - 1;
    low = low * 0.986 + white * 0.014;
    mid = mid * 0.83 + white * 0.17;
    let sample = 0;
    if (kind === "fire") {
      if (random() < 0.0012) crackle = 0.12 + random() * 0.48;
      crackle *= 0.965;
      sample =
        (mid * 0.22 + low * 0.66 + crackle * white * 0.9) *
        (0.72 + 0.28 * Math.sin(t * 0.51) ** 2);
    }
    if (kind === "day") {
      sample = low * (0.43 + 0.22 * Math.sin(t * 0.81)) + mid * 0.047;
      for (const event of birdEvents) {
        const at = t - event.start;
        if (at >= 0 && at < event.duration) {
          const env = Math.sin((at / event.duration) * Math.PI) ** 2;
          sample +=
            Math.sin(
              2 *
                Math.PI *
                (event.freq * at + 450 * at * at + 12 * Math.sin(at * 24)),
            ) *
            env *
            0.065;
        }
      }
    }
    if (kind === "night") {
      const gust = 0.35 + 0.65 * Math.sin(t * 0.35) ** 2;
      sample = low * 0.75 * gust + mid * 0.045 * gust;
      const isChirping = Math.sin(t * 0.7) > 0.55;
      const chirp = Math.max(0, Math.sin(t * 5.2 * Math.PI * 2)) ** 8;
      if (isChirping)
        sample += Math.sin(t * 2 * Math.PI * 3500) * chirp * 0.008;
    }
    if (kind === "dread") {
      const swell = 0.6 + 0.4 * Math.sin((t * 2 * Math.PI) / 6);
      sample =
        (Math.sin(2 * Math.PI * 41 * t) * 0.3 +
          Math.sin(2 * Math.PI * 43.5 * t) * 0.26 +
          Math.sin(2 * Math.PI * 61.5 * t + Math.sin(t * 2.2)) * 0.12 +
          low * 0.7) *
        swell;
    }
    if (kind === "step") {
      const envelope = Math.exp(-t * 12) * Math.min(1, t * 150);
      sample =
        (low * 1.7 +
          mid * 0.65 +
          white * 0.1 +
          Math.sin(2 * Math.PI * 70 * t) * 0.1) *
        envelope;
    }
    const edge =
      kind === "step" ? 1 : Math.min(1, t / 0.35, (length - t) / 0.35);
    samples[i] = sample * edge;
  }
  return samples;
}
await mkdir("public/audio", { recursive: true });
for (const [kind, length, seed] of [
  ["fire", 14, 23],
  ["day", 22, 51],
  ["night", 18, 81],
  ["dread", 12, 93],
  ["step", 0.42, 97],
] as const)
  await Bun.write(
    "public/audio/" + kind + ".wav",
    wav(create(kind, length, seed)),
  );
for (const name of Object.keys(
  creatureSamples,
) as (keyof typeof creatureSamples)[])
  await Bun.write(
    "public/audio/" + name + ".wav",
    wav(createCreatureSample(name)),
  );
console.log("Created original, procedural PCM ambience and creature samples.");
