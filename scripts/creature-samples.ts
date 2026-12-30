import { burst, curve, mix, normalize, speak } from "./synth";
const SHOT_PEAK = 0.85;
const throat = (scale: number) => [
  { hz: 260 * scale, q: 2.2, gain: 1 },
  { hz: 620 * scale, q: 3, gain: 0.8 },
  { hz: 1350 * scale, q: 3.5, gain: 0.5 },
  { hz: 2600 * scale, q: 3, gain: 0.28 },
];
/** The one-shot sounds that no recording covers. All of them are synthesized. */
export const creatureSamples = {
  mutter: () =>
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
