import { mkdir } from "node:fs/promises";
import { rng } from "../src/domain/math";
import { creatureSamples, createCreatureSample } from "./creature-samples";
import { createFootstep, FOOTSTEP_SEEDS } from "./footsteps";
import {
  createBell,
  createChime,
  createRadioCall,
  createTrapSnap,
  createTreeCrack,
  createTreeThud,
} from "./forest-samples";
import { SAMPLE_RATE, wav } from "./synth";
import { createGateCreak, createStorm } from "./weather-samples";
import { createHammering, createSawing } from "./workshop-samples";
const DREAD_SECONDS = 12;
const DREAD_SEED = 93;
const EDGE_SECONDS = 0.35;
/** A low drone that swells when something hunts the player. */
function createDread() {
  const random = rng(DREAD_SEED);
  const samples = new Float32Array(DREAD_SECONDS * SAMPLE_RATE);
  let rumble = 0;
  return samples.map((_, i) => {
    const t = i / SAMPLE_RATE;
    rumble = rumble * 0.986 + (random() * 2 - 1) * 0.014;
    const swell = 0.6 + 0.4 * Math.sin((t * 2 * Math.PI) / 6);
    const edge = Math.min(
      1,
      t / EDGE_SECONDS,
      (DREAD_SECONDS - t) / EDGE_SECONDS,
    );
    const drone =
      Math.sin(2 * Math.PI * 41 * t) * 0.3 +
      Math.sin(2 * Math.PI * 43.5 * t) * 0.26 +
      Math.sin(2 * Math.PI * 61.5 * t + Math.sin(t * 2.2)) * 0.12;
    return (drone + rumble * 0.7) * swell * edge;
  });
}
const save = (name: string, samples: Float32Array) =>
  Bun.write(`public/audio/${name}.wav`, wav(samples));
await mkdir("public/audio", { recursive: true });
await save("dread", createDread());
for (const [i, seed] of FOOTSTEP_SEEDS.entries())
  await save(`step-${i + 1}`, createFootstep(seed));
for (const name of Object.keys(
  creatureSamples,
) as (keyof typeof creatureSamples)[])
  await save(name, createCreatureSample(name));
await save("saw", createSawing());
await save("hammer", createHammering());
await save("gate", createGateCreak());
await save("storm", createStorm());
await save("crack", createTreeCrack());
await save("thud", createTreeThud());
await save("chime", createChime());
await save("bell", createBell());
await save("trap", createTrapSnap());
await save("radio", createRadioCall());
console.log(
  "Created original, procedural drone, footsteps, creatures, wood work, storm and signals.",
);
