import { burst, curve, mix, normalize, speak } from "./synth";
const SHOT_PEAK = 0.85;
const throat = (scale: number) => [
  { hz: 260 * scale, q: 2.2, gain: 1 },
  { hz: 620 * scale, q: 3, gain: 0.8 },
  { hz: 1350 * scale, q: 3.5, gain: 0.5 },
  { hz: 2600 * scale, q: 3, gain: 0.28 },
];
const howlVoice = (seed: number, pitch: number, seconds: number) =>
  speak({
    seconds,
    seed,
    pitch: curve(
      [0, pitch * 0.62],
      [0.14, pitch],
      [0.6, pitch * 1.04],
      [0.85, pitch * 0.86],
      [1, pitch * 0.6],
    ),
    loudness: curve([0, 0], [0.12, 0.8], [0.55, 1], [0.85, 0.5], [1, 0]),
    breath: 0.1,
    roughness: 0.08,
    flutterHz: 5.5,
    formants: [
      { hz: pitch, q: 5, gain: 1.2 },
      { hz: pitch * 2, q: 5, gain: 0.45 },
      { hz: 1150, q: 4, gain: 0.18 },
    ],
  });
/** Every one-shot sound of the game except footsteps. All of them are synthesized. */
export const creatureSamples = {
  growl: () =>
    speak({
      seconds: 2.1,
      seed: 301,
      pitch: curve([0, 62], [0.4, 78], [1, 55]),
      loudness: curve([0, 0], [0.18, 0.8], [0.6, 1], [1, 0]),
      breath: 0.34,
      roughness: 0.85,
      flutterHz: 27,
      formants: throat(0.85),
    }),
  snarl: () =>
    speak({
      seconds: 0.95,
      seed: 302,
      pitch: curve([0, 95], [0.3, 185], [0.7, 150], [1, 80]),
      loudness: curve([0, 0], [0.08, 1], [0.6, 0.9], [1, 0]),
      breath: 0.45,
      roughness: 0.75,
      flutterHz: 36,
      formants: throat(1.25),
    }),
  howl: () =>
    mix(
      { at: 0, samples: howlVoice(303, 410, 4.2) },
      { at: 1.1, samples: howlVoice(304, 345, 4) },
      { at: 1.9, samples: howlVoice(305, 520, 3.1) },
    ),
  roar: () =>
    speak({
      seconds: 2,
      seed: 306,
      pitch: curve([0, 48], [0.2, 92], [0.6, 80], [1, 42]),
      loudness: curve([0, 0], [0.12, 1], [0.6, 0.95], [1, 0]),
      breath: 0.42,
      roughness: 0.7,
      flutterHz: 22,
      formants: throat(0.62),
    }),
  shout: () =>
    speak({
      seconds: 1.15,
      seed: 307,
      pitch: curve([0, 120], [0.2, 235], [0.6, 205], [1, 105]),
      loudness: curve([0, 0], [0.08, 1], [0.65, 0.85], [1, 0]),
      breath: 0.24,
      roughness: 0.55,
      flutterHz: 41,
      formants: [
        { hz: 720, q: 5, gain: 1 },
        { hz: 1180, q: 6, gain: 0.75 },
        { hz: 2650, q: 6, gain: 0.4 },
      ],
    }),
  whimper: () =>
    speak({
      seconds: 0.55,
      seed: 308,
      pitch: curve([0, 520], [0.15, 880], [0.5, 700], [1, 390]),
      loudness: curve([0, 0], [0.06, 1], [0.5, 0.6], [1, 0]),
      breath: 0.16,
      roughness: 0.3,
      flutterHz: 24,
      formants: [
        { hz: 850, q: 3, gain: 1 },
        { hz: 1800, q: 4, gain: 0.6 },
      ],
    }),
  bite: () =>
    mix(
      {
        at: 0,
        samples: burst({
          seconds: 0.09,
          seed: 309,
          brightness: 0.9,
          decay: 75,
          thumpHz: 0,
        }),
      },
      {
        at: 0.035,
        samples: burst({
          seconds: 0.12,
          seed: 310,
          brightness: 0.6,
          decay: 55,
          thumpHz: 190,
        }),
      },
    ),
  flesh: () =>
    mix(
      {
        at: 0,
        samples: burst({
          seconds: 0.34,
          seed: 311,
          brightness: 0.2,
          decay: 17,
          thumpHz: 62,
        }),
      },
      {
        at: 0.03,
        samples: burst({
          seconds: 0.18,
          seed: 312,
          brightness: 0.55,
          decay: 32,
          thumpHz: 0,
        }),
      },
    ),
  hurt: () =>
    speak({
      seconds: 0.5,
      seed: 313,
      pitch: curve([0, 190], [0.2, 170], [1, 95]),
      loudness: curve([0, 0], [0.05, 1], [0.4, 0.7], [1, 0]),
      breath: 0.32,
      roughness: 0.35,
      flutterHz: 33,
      formants: [
        { hz: 560, q: 5, gain: 1 },
        { hz: 1050, q: 5, gain: 0.7 },
        { hz: 2450, q: 5, gain: 0.25 },
      ],
    }),
  breath: () =>
    speak({
      seconds: 1.5,
      seed: 314,
      pitch: curve([0, 90], [1, 80]),
      loudness: curve(
        [0, 0],
        [0.2, 0.55],
        [0.4, 0],
        [0.48, 0],
        [0.62, 1],
        [1, 0],
      ),
      breath: 0.97,
      roughness: 0.1,
      flutterHz: 9,
      formants: [
        { hz: 780, q: 1.8, gain: 1 },
        { hz: 1900, q: 2.2, gain: 0.6 },
      ],
    }),
  twig: () =>
    mix(
      {
        at: 0,
        samples: burst({
          seconds: 0.07,
          seed: 315,
          brightness: 0.85,
          decay: 90,
          thumpHz: 420,
        }),
      },
      {
        at: 0.06,
        samples: burst({
          seconds: 0.1,
          seed: 316,
          brightness: 0.7,
          decay: 60,
          thumpHz: 260,
        }),
      },
      {
        at: 0.2,
        samples: burst({
          seconds: 0.4,
          seed: 317,
          brightness: 0.35,
          decay: 14,
          thumpHz: 0,
        }).map((s) => s * 0.3),
      },
    ),
};
export const createCreatureSample = (name: keyof typeof creatureSamples) =>
  normalize(creatureSamples[name](), SHOT_PEAK);
