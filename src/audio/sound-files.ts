/** Every sound and the files with its takes. A random take plays each time. */
export const LOOP_FILES = {
  fire: "fire.mp3",
  day: "day.mp3",
  night: "night.mp3",
  dread: "dread.wav",
  heart: "heart.mp3",
  storm: "storm.wav",
} as const;
export const SHOT_FILES = {
  step: ["step-1.wav", "step-2.wav", "step-3.wav", "step-4.wav"],
  growl: ["growl-1.mp3", "growl-2.mp3", "growl-3.mp3"],
  snarl: ["snarl-1.mp3", "snarl-2.mp3", "snarl-3.mp3"],
  breath: ["breath-1.mp3", "breath-2.mp3", "breath-3.mp3"],
  howl: ["howl.mp3"],
  whoosh: ["whoosh.mp3"],
  mutter: ["mutter.wav"],
  roar: ["roar.wav"],
  shout: ["shout.wav"],
  whimper: ["whimper.wav"],
  bite: ["bite.wav"],
  flesh: ["flesh.wav"],
  hurt: ["hurt.wav"],
  twig: ["twig.wav"],
  saw: ["saw.wav"],
  hammer: ["hammer.wav"],
  gate: ["gate.wav"],
  crack: ["crack.wav"],
  thud: ["thud.wav"],
  chime: ["chime.wav"],
  bell: ["bell.wav"],
  trap: ["trap.wav"],
  radio: ["radio.wav"],
} as const;
export type LoopName = keyof typeof LOOP_FILES;
export type ShotName = keyof typeof SHOT_FILES;
export const AUDIO_FILES: string[] = [
  ...Object.values(LOOP_FILES),
  ...Object.values(SHOT_FILES).flat(),
];
/** MP3 loops repeat themselves this long outside of the loop, at both ends. */
export const LOOP_PADDING_SECONDS = 0.25;
