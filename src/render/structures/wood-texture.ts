import * as THREE from "three";
import { rng } from "../../domain/math";
const WIDTH = 256;
const HEIGHT = 512;
const SEED = 77;
const TAU = Math.PI * 2;
const KNOTS = 5;
const PALE = [214, 178, 128] as const;
const DARK = [142, 98, 58] as const;
type Wave = { across: number; along: number; phase: number; size: number };
/** Whole numbers of waves repeat without a seam. */
function createWaves(random: () => number) {
  const wave = (across: number, along: number, size: number): Wave => ({
    across: Math.round(across * (0.7 + random() * 0.6)),
    along: Math.round(along * random()),
    phase: random() * TAU,
    size,
  });
  return [
    wave(7, 2, 0.3),
    wave(17, 3, 0.26),
    wave(34, 3, 0.22),
    wave(71, 4, 0.18),
    wave(110, 6, 0.14),
  ];
}
/** The shortest way between two places of a texture that repeats. */
const wrapped = (gap: number) => gap - Math.round(gap);
/** Sawn wood with grain along v and a few knots. */
export function createWoodTexture() {
  const random = rng(SEED);
  const waves = createWaves(random);
  const knots = Array.from({ length: KNOTS }, () => ({
    u: random(),
    v: random(),
    radius: 0.012 + random() * 0.014,
  }));
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) {
      const v = y / HEIGHT;
      let u = x / WIDTH;
      let shade = 0;
      for (const knot of knots) {
        const du = wrapped(u - knot.u),
          dv = wrapped(v - knot.v) * 0.45;
        const near = Math.exp(-(du * du + dv * dv) / (knot.radius * 0.09));
        // The grain flows around a knot, and its core is dark.
        u += du * near * 0.5;
        shade += Math.exp(-(du * du + dv * dv) / knot.radius ** 2) * 0.9;
      }
      for (const { across, along, phase, size } of waves)
        shade +=
          (0.5 + 0.5 * Math.sin(TAU * (u * across + v * along) + phase)) ** 2 *
          size;
      const dark = Math.min(1, shade * 0.85 + random() * 0.06);
      const at = (y * WIDTH + x) * 4;
      PALE.forEach((pale, channel) => {
        data[at + channel] = pale + (DARK[channel]! - pale) * dark;
      });
      data[at + 3] = 255;
    }
  const texture = new THREE.DataTexture(data, WIDTH, HEIGHT);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
