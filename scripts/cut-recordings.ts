import { $ } from "bun";
import { LOOP_PADDING_SECONDS } from "../src/audio/sound-files";
/**
 * Cuts the recordings of `audio-sources` into the short files that the game loads.
 * Needs ffmpeg. The levels match the synthetic samples that these files replaced,
 * so the balance of the mix stays the same.
 */
const SOURCES = "audio-sources/";
const OUTPUT = "public/audio/";
const RATE = 44100;
const PEAK = 0.89;
const FADE_SECONDS = 0.03;
const CROSSFADE_SECONDS = 2;
const FOREST = "freesound_community-canadian-forest-ambiance-19410.mp3";
const CAMPFIRE = "prem_adhikary-warm-camp-fire-high-quality-176816.mp3";
const HEARTBEAT = "freesound_community-heartbeat-with-deep-breaths-55210.mp3";
const HOWL = "dragon-studio-wolf-howl-2-359870.mp3";
const ANGRY_DOG = "freesound_community-very-angry-dog-101287.mp3";
const GROWLING_DOG =
  "scottishperson-sound-effect-dog-barking-and-growling-03-367318.mp3";
const BREATHING =
  "ribhavagrawal-heavy-breathing-sound-effect-type-02-294195.mp3";
const WHOOSH = "dragon-studio-whoosh-effect-382717.mp3";
type Cut = {
  source: string;
  from: number;
  to: number;
  /** Mean level in dBFS. */
  level: number;
};
type LoopCut = Cut & {
  /** How far the length may change, so that a rhythm continues over the seam. */
  search?: number;
};
const shots: Record<string, Cut> = {
  howl: { source: HOWL, from: 1, to: 6.6, level: -13 },
  "snarl-1": { source: ANGRY_DOG, from: 0.98, to: 2.3, level: -13 },
  "snarl-2": { source: ANGRY_DOG, from: 3.12, to: 4.35, level: -13 },
  "snarl-3": { source: ANGRY_DOG, from: 5.36, to: 6.6, level: -13 },
  "growl-1": { source: GROWLING_DOG, from: 0.12, to: 1.3, level: -15 },
  "growl-2": { source: GROWLING_DOG, from: 2.68, to: 4.3, level: -15 },
  "growl-3": { source: GROWLING_DOG, from: 4.25, to: 5.85, level: -15 },
  "breath-1": { source: BREATHING, from: 1.22, to: 2.6, level: -17 },
  "breath-2": { source: BREATHING, from: 2.62, to: 3.9, level: -17 },
  "breath-3": { source: BREATHING, from: 3.92, to: 5.35, level: -17 },
  whoosh: { source: WHOOSH, from: 0.05, to: 0.5, level: -17 },
};
const loops: Record<string, LoopCut> = {
  fire: { source: CAMPFIRE, from: 40, to: 70, level: -25 },
  day: { source: FOREST, from: 36, to: 76, level: -30 },
  night: { source: FOREST, from: 238, to: 278, level: -30 },
  heart: { source: HEARTBEAT, from: 10, to: 30, level: -20, search: 3 },
};
async function decode({ source, from }: Cut, seconds: number) {
  const raw =
    await $`ffmpeg -v error -ss ${from} -t ${seconds} -i ${SOURCES + source} -ac 1 -ar ${RATE} -f f32le -`.arrayBuffer();
  return new Float32Array(raw);
}
async function encode(name: string, samples: Float32Array) {
  const input = new Blob([samples.buffer as ArrayBuffer]);
  await $`ffmpeg -v error -y -f f32le -ar ${RATE} -ac 1 -i - -map_metadata -1 -c:a libmp3lame -b:a 96k ${OUTPUT + name + ".mp3"} < ${input}`;
}
/** Raises the sound to its mean level and rounds off the few peaks above the limit. */
function level(samples: Float32Array, decibels: number) {
  const power = samples.reduce((sum, s) => sum + s * s, 0) / samples.length;
  const gain = 10 ** (decibels / 20) / Math.sqrt(power);
  return samples.map((s) => PEAK * Math.tanh((s * gain) / PEAK));
}
function fadeEdges(samples: Float32Array) {
  const fade = FADE_SECONDS * RATE;
  return samples.map(
    (s, i) => s * Math.min(1, i / fade, (samples.length - 1 - i) / fade),
  );
}
/** Loudness in steps of 10 ms. It shows where the beats are. */
function envelope(samples: Float32Array) {
  const hop = RATE / 100;
  return Array.from({ length: Math.floor(samples.length / hop) }, (_, i) =>
    samples
      .subarray(i * hop, (i + 1) * hop)
      .reduce((sum, s) => sum + Math.abs(s), 0),
  );
}
function likeness(a: number[], b: number[]) {
  const mean = (values: number[]) =>
    values.reduce((sum, v) => sum + v, 0) / values.length;
  const [meanA, meanB] = [mean(a), mean(b)];
  const product = (x: number[], mx: number, y: number[], my: number) =>
    x.reduce((sum, v, i) => sum + (v - mx) * (y[i]! - my), 0);
  return (
    product(a, meanA, b, meanB) /
    Math.sqrt(product(a, meanA, a, meanA) * product(b, meanB, b, meanB))
  );
}
/** The loop length, in seconds, whose end sounds most like its start. */
function rhythmicLength(samples: Float32Array, shortest: number, search = 0) {
  const loudness = envelope(samples);
  const window = CROSSFADE_SECONDS * 100;
  const start = loudness.slice(0, window);
  const lengths = Array.from(
    { length: search * 100 + 1 },
    (_, i) => shortest * 100 + i,
  );
  const scores = lengths.map((n) =>
    search ? likeness(start, loudness.slice(n, n + window)) : 0,
  );
  const best = scores.indexOf(Math.max(...scores));
  return { seconds: lengths[best]! / 100, score: scores[best]! };
}
/**
 * Blends what follows the loop into its start. The file then repeats itself for a
 * moment on both sides, so the silence that MP3 adds never falls inside the loop.
 */
function closeLoop(samples: Float32Array, length: number, isRhythmic: boolean) {
  const fade = CROSSFADE_SECONDS * RATE;
  const loop = samples.slice(0, length);
  for (let i = 0; i < fade; i++) {
    const share = i / fade;
    const tail = samples[length + i]!;
    loop[i] = isRhythmic
      ? loop[i]! * share + tail * (1 - share)
      : loop[i]! * Math.sqrt(share) + tail * Math.sqrt(1 - share);
  }
  const padding = LOOP_PADDING_SECONDS * RATE;
  return Float32Array.from(
    { length: length + 2 * padding },
    (_, i) => loop[(i - padding + length) % length]!,
  );
}
async function cutShot([name, cut]: [string, Cut]) {
  const samples = await decode(cut, cut.to - cut.from);
  await encode(name, fadeEdges(level(samples, cut.level)));
}
async function cutLoop([name, cut]: [string, LoopCut]) {
  const shortest = cut.to - cut.from;
  const search = cut.search ?? 0;
  const samples = await decode(cut, shortest + search + CROSSFADE_SECONDS + 1);
  const { seconds, score } = rhythmicLength(samples, shortest, search);
  const loop = closeLoop(samples, Math.round(seconds * RATE), search > 0);
  await encode(name, level(loop, cut.level));
  console.log(`${name}: ${seconds} s, seam likeness ${score.toFixed(2)}`);
}
await Promise.all([
  ...Object.entries(shots).map(cutShot),
  ...Object.entries(loops).map(cutLoop),
]);
