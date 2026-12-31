import type { Vec2 } from "../domain/types";
import {
  AUDIO_FILES,
  LOOP_FILES,
  LOOP_PADDING_SECONDS,
  SHOT_FILES,
  type LoopName,
  type ShotName,
} from "./sound-files";
export type Shot = {
  name: ShotName;
  volume: number;
  /** Playback speed. 1 when omitted. */
  rate?: number;
  /** Where the sound comes from. The player's own sounds have no position. */
  position?: Vec2;
  /** Distance at which the sound starts to fade. */
  reach?: number;
  /** Lets the forest answer with a faint echo. */
  echo?: boolean;
  /** Seconds until the sound starts. */
  delay?: number;
};
export type Loop = { gain: GainNode; rate: AudioParam };
const PITCH_SPREAD = 0.14;
const DEFAULT_REACH = 4;
const MAX_VOICES = 24;
/** Tree trunks throw a sound back late, dull and quiet. */
const ECHO = { seconds: 0.23, feedback: 0.34, cutoffHz: 1500, volume: 0.3 };
/** Holds the decoded samples and plays them through one output. */
export class SoundBank {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly echo: AudioNode;
  private voices = 0;
  constructor(
    private readonly context: AudioContext,
    private readonly output: AudioNode,
  ) {
    this.echo = this.createEcho();
  }
  async load() {
    await Promise.all(
      AUDIO_FILES.map(async (name) => {
        const response = await fetch(
          import.meta.env.BASE_URL + "audio/" + name,
        );
        if (!response.ok) throw new Error("Missing sound: " + name);
        const data = await response.arrayBuffer();
        this.buffers.set(name, await this.context.decodeAudioData(data));
      }),
    );
  }
  private createEcho() {
    const { context } = this;
    const input = new GainNode(context, { gain: ECHO.volume });
    const delay = new DelayNode(context, { delayTime: ECHO.seconds });
    const dull = new BiquadFilterNode(context, {
      type: "lowpass",
      frequency: ECHO.cutoffHz,
    });
    const feedback = new GainNode(context, { gain: ECHO.feedback });
    input.connect(delay).connect(dull).connect(this.output);
    dull.connect(feedback).connect(delay);
    return input;
  }
  /** Starts a silent loop. Its gain fades it in. */
  startLoop(name: LoopName, destination: AudioNode = this.output): Loop {
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    const file = LOOP_FILES[name];
    const buffer = this.buffers.get(file)!;
    source.buffer = buffer;
    source.loop = true;
    if (file.endsWith(".mp3")) {
      source.loopStart = LOOP_PADDING_SECONDS;
      source.loopEnd = buffer.duration - LOOP_PADDING_SECONDS;
    }
    gain.gain.value = 0;
    source.connect(gain).connect(destination);
    source.start(0, source.loopStart);
    return { gain, rate: source.playbackRate };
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
  private pickTake(name: ShotName) {
    const takes = SHOT_FILES[name];
    return this.buffers.get(takes[Math.floor(Math.random() * takes.length)]!);
  }
  play({
    name,
    volume,
    rate = 1,
    position,
    reach = DEFAULT_REACH,
    echo = false,
    delay = 0,
  }: Shot) {
    const buffer = this.pickTake(name);
    if (!buffer || this.voices >= MAX_VOICES) return;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.playbackRate.value =
      rate * (1 + (Math.random() - 0.5) * PITCH_SPREAD);
    gain.gain.value = volume;
    const panner = position && this.createPanner(position, reach);
    source.connect(gain).connect(panner ?? this.output);
    if (echo) (panner ?? gain).connect(this.echo);
    this.voices++;
    source.onended = () => {
      this.voices--;
      gain.disconnect();
      panner?.disconnect();
    };
    source.start(this.context.currentTime + delay);
  }
}
