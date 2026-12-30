import type { Vec2 } from "../domain/types";
export const LOOPS = ["fire", "day", "night", "dread"] as const;
export const SHOTS = [
  "step",
  "growl",
  "snarl",
  "howl",
  "roar",
  "shout",
  "whimper",
  "bite",
  "flesh",
  "hurt",
  "breath",
  "twig",
] as const;
export type LoopName = (typeof LOOPS)[number];
export type ShotName = (typeof SHOTS)[number];
export type Shot = {
  name: ShotName;
  volume: number;
  /** Playback speed. 1 when omitted. */
  rate?: number;
  /** Where the sound comes from. The player's own sounds have no position. */
  position?: Vec2;
  /** Distance at which the sound starts to fade. */
  reach?: number;
};
const PITCH_SPREAD = 0.14;
const DEFAULT_REACH = 4;
const MAX_VOICES = 24;
/** Holds the decoded samples and plays them through one output. */
export class SoundBank {
  private readonly buffers = new Map<string, AudioBuffer>();
  private voices = 0;
  constructor(
    private readonly context: AudioContext,
    private readonly output: AudioNode,
  ) {}
  async load() {
    await Promise.all(
      [...LOOPS, ...SHOTS].map(async (name) => {
        const response = await fetch(
          import.meta.env.BASE_URL + "audio/" + name + ".wav",
        );
        const data = await response.arrayBuffer();
        this.buffers.set(name, await this.context.decodeAudioData(data));
      }),
    );
  }
  /** Starts a silent loop and returns the gain that fades it in. */
  startLoop(name: LoopName, destination: AudioNode = this.output) {
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = this.buffers.get(name)!;
    source.loop = true;
    gain.gain.value = 0;
    source.connect(gain).connect(destination);
    source.start();
    return gain;
  }
  createPanner({ x, z }: Vec2, reach: number) {
    const panner = new PannerNode(this.context, {
      panningModel: "HRTF",
      distanceModel: "inverse",
      refDistance: reach,
      rolloffFactor: 1.4,
      positionX: x,
      positionY: 1,
      positionZ: z,
    });
    panner.connect(this.output);
    return panner;
  }
  play({ name, volume, rate = 1, position, reach = DEFAULT_REACH }: Shot) {
    const buffer = this.buffers.get(name);
    if (!buffer || this.voices >= MAX_VOICES) return;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.playbackRate.value =
      rate * (1 + (Math.random() - 0.5) * PITCH_SPREAD);
    gain.gain.value = volume;
    const panner = position && this.createPanner(position, reach);
    source.connect(gain).connect(panner ?? this.output);
    this.voices++;
    source.onended = () => {
      this.voices--;
      gain.disconnect();
      panner?.disconnect();
    };
    source.start();
  }
}
