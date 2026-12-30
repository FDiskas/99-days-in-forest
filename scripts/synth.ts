import { rng } from "../src/domain/math";
export const SAMPLE_RATE = 32000;
const TAU = Math.PI * 2;
export type Curve = (progress: number) => number;
/** Straight lines between [progress, value] points. */
export const curve =
  (...points: [number, number][]): Curve =>
  (progress) => {
    const next = points.findIndex(([at]) => at >= progress);
    if (next === 0) return points[0]![1];
    if (next < 0) return points.at(-1)![1];
    const [fromAt, from] = points[next - 1]!,
      [toAt, to] = points[next]!;
    return from + ((to - from) * (progress - fromAt)) / (toAt - fromAt);
  };
export type Formant = { hz: number; q: number; gain: number };
export type Voice = {
  seconds: number;
  seed: number;
  pitch: Curve;
  loudness: Curve;
  /** Share of breath noise in the source, 0..1. */
  breath: number;
  /** Depth of the irregular flutter that makes a throat growl, 0..1. */
  roughness: number;
  flutterHz: number;
  formants: Formant[];
};
/** Two-pole band-pass filter with a constant peak gain. */
function bandPass({ hz, q }: Formant) {
  const omega = (TAU * hz) / SAMPLE_RATE;
  const alpha = Math.sin(omega) / (2 * q);
  const a0 = 1 + alpha,
    a1 = (-2 * Math.cos(omega)) / a0,
    a2 = (1 - alpha) / a0,
    b = alpha / a0;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  return (x: number) => {
    const y = b * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}
/** A vocal tract: a buzzing, breathy source shaped by resonances. */
export function speak(voice: Voice) {
  const random = rng(voice.seed);
  const samples = new Float32Array(Math.round(voice.seconds * SAMPLE_RATE));
  const filters = voice.formants.map(bandPass);
  let phase = 0,
    flutterPhase = 0,
    wobble = 0;
  for (let i = 0; i < samples.length; i++) {
    const progress = i / samples.length;
    wobble += (random() * 2 - 1 - wobble) * 0.003;
    phase += (voice.pitch(progress) * (1 + wobble * 1.6)) / SAMPLE_RATE;
    flutterPhase += (voice.flutterHz * (1 + wobble * 9)) / SAMPLE_RATE;
    const saw = (phase % 1) * 2 - 1;
    const flutter =
      1 - voice.roughness * (0.5 + 0.5 * Math.sin(flutterPhase * TAU)) ** 2;
    const source =
      (saw * (1 - voice.breath) + (random() * 2 - 1) * voice.breath) * flutter;
    const shaped = filters.reduce(
      (sum, filter, n) => sum + filter(source) * voice.formants[n]!.gain,
      0,
    );
    samples[i] = Math.tanh(shaped * 2.4) * voice.loudness(progress);
  }
  return samples;
}
export type Burst = {
  seconds: number;
  seed: number;
  /** Higher values keep more of the high frequencies, 0..1. */
  brightness: number;
  decay: number;
  thumpHz: number;
};
/** A short noise hit with a falling low thump. */
export function burst({ seconds, seed, brightness, decay, thumpHz }: Burst) {
  const random = rng(seed);
  const samples = new Float32Array(Math.round(seconds * SAMPLE_RATE));
  let filtered = 0,
    phase = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / SAMPLE_RATE;
    filtered += (random() * 2 - 1 - filtered) * brightness;
    phase += (thumpHz * (1 + Math.exp(-t * 40))) / SAMPLE_RATE;
    samples[i] =
      (filtered * 1.4 + (thumpHz ? Math.sin(phase * TAU) * 0.8 : 0)) *
      Math.exp(-t * decay) *
      Math.min(1, t * 900);
  }
  return samples;
}
export function mix(...layers: { at: number; samples: Float32Array }[]) {
  const starts = layers.map(({ at }) => Math.round(at * SAMPLE_RATE));
  const result = new Float32Array(
    Math.max(...layers.map(({ samples }, i) => samples.length + starts[i]!)),
  );
  layers.forEach(({ samples }, i) =>
    samples.forEach((sample, j) => {
      result[starts[i]! + j]! += sample;
    }),
  );
  return result;
}
export function normalize(samples: Float32Array, peak: number) {
  const loudest = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 1e-6);
  return samples.map((sample) => (sample * peak) / loudest);
}
export function wav(samples: Float32Array) {
  const buffer = new ArrayBuffer(44 + samples.length * 2),
    view = new DataView(buffer);
  const label = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++)
      view.setUint8(at + i, text.charCodeAt(i));
  };
  label(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  label(8, "WAVE");
  label(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) =>
    view.setInt16(
      44 + i * 2,
      Math.round(Math.max(-1, Math.min(1, sample)) * 32767),
      true,
    ),
  );
  return buffer;
}
