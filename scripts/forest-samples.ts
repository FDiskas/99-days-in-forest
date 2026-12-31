import { rng } from "../src/domain/math";
import { burst, mix, normalize, SAMPLE_RATE } from "./synth";
const TAU = Math.PI * 2;
const PEAK = 0.6;
type Partial = { hz: number; gain: number; decay: number };
/** Pure tones that fade, like struck metal or glass. */
function ring(seconds: number, partials: Partial[]) {
  const samples = new Float32Array(Math.round(seconds * SAMPLE_RATE));
  return samples.map((_, i) => {
    const t = i / SAMPLE_RATE;
    const sum = partials.reduce(
      (total, { hz, gain, decay }) =>
        total + Math.sin(TAU * hz * t) * gain * Math.exp(-t * decay),
      0,
    );
    return sum * Math.min(1, t * 400) * Math.min(1, (seconds - t) * 20);
  });
}
/** Fibres of a trunk break one after the other, faster and faster. */
export function createTreeCrack() {
  const random = rng(701);
  const snaps = [0, 0.16, 0.29, 0.38, 0.45, 0.5, 0.54, 0.6].map((at, i) => ({
    at,
    samples: burst({
      seconds: 0.18,
      seed: 710 + i,
      brightness: 0.35 + random() * 0.4,
      decay: 34 + random() * 30,
      thumpHz: 120 + random() * 160,
    }).map((sample) => sample * (0.45 + i * 0.08)),
  }));
  return normalize(mix(...snaps), PEAK);
}
/** The crown rushes through the air into the ground. */
export function createTreeThud() {
  const leaves = burst({
    seconds: 1.3,
    seed: 731,
    brightness: 0.3,
    decay: 3.6,
    thumpHz: 0,
  });
  const trunk = burst({
    seconds: 0.7,
    seed: 732,
    brightness: 0.08,
    decay: 8,
    thumpHz: 48,
  });
  const branches = burst({
    seconds: 0.25,
    seed: 733,
    brightness: 0.6,
    decay: 26,
    thumpHz: 160,
  });
  return normalize(
    mix(
      { at: 0, samples: leaves.map((sample) => sample * 0.4) },
      { at: 0.02, samples: trunk.map((sample) => sample * 1.6) },
      { at: 0.11, samples: branches.map((sample) => sample * 0.35) },
    ),
    0.75,
  );
}
/** Two soft notes for good news. */
export function createChime() {
  const note = (hz: number) =>
    ring(1.6, [
      { hz, gain: 0.6, decay: 2.8 },
      { hz: hz * 2, gain: 0.2, decay: 4.5 },
      { hz: hz * 3.01, gain: 0.07, decay: 8 },
    ]);
  return normalize(
    mix({ at: 0, samples: note(392) }, { at: 0.2, samples: note(587.3) }),
    0.42,
  );
}
/** An iron bell that somebody strikes three times. */
export function createBell() {
  const stroke = ring(1.3, [
    { hz: 622, gain: 0.5, decay: 3.2 },
    { hz: 747, gain: 0.3, decay: 4 },
    { hz: 1245, gain: 0.32, decay: 5 },
    { hz: 1872, gain: 0.18, decay: 8 },
    { hz: 3310, gain: 0.08, decay: 14 },
  ]);
  return normalize(
    mix(
      { at: 0, samples: stroke },
      { at: 0.26, samples: stroke },
      { at: 0.52, samples: stroke },
    ),
    PEAK,
  );
}
/** Wood and spikes that snap together. */
export function createTrapSnap() {
  const snap = burst({
    seconds: 0.16,
    seed: 751,
    brightness: 0.75,
    decay: 42,
    thumpHz: 230,
  });
  const rattle = burst({
    seconds: 0.24,
    seed: 752,
    brightness: 0.4,
    decay: 24,
    thumpHz: 130,
  });
  return normalize(
    mix(
      { at: 0, samples: snap },
      { at: 0.07, samples: rattle.map((sample) => sample * 0.6) },
    ),
    PEAK,
  );
}
/** Noise of an empty channel with a whistle and four calls. */
export function createRadioCall() {
  const random = rng(761);
  const seconds = 2.2;
  let hiss = 0;
  const samples = new Float32Array(Math.round(seconds * SAMPLE_RATE));
  return normalize(
    samples.map((_, i) => {
      const t = i / SAMPLE_RATE;
      hiss += (random() * 2 - 1 - hiss) * 0.4;
      const isCalling = t > 0.5 && (t - 0.5) % 0.4 < 0.22;
      const call = isCalling ? Math.sin(TAU * 880 * t) * 0.5 : 0;
      const whistle = Math.sin(TAU * (1500 * t + 90 * Math.sin(t * 5))) * 0.05;
      const edge = Math.min(1, t * 12, (seconds - t) * 6);
      return (hiss * 0.45 + whistle + call) * edge;
    }),
    0.45,
  );
}
