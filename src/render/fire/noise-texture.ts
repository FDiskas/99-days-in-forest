import * as THREE from "three";
import type { Node } from "three/webgpu";
import { texture3D } from "three/tsl";
import { rng } from "../../domain/math";
const CELLS = 8;
const TEXELS_PER_CELL = 4;
const SIZE = CELLS * TEXELS_PER_CELL;
const BYTE = 255;
const { lerp, smoothstep } = THREE.MathUtils;
type Corner = (x: number, y: number, z: number) => number;
/** Random values on a grid that repeats, so that the texture has no seam. */
function randomGrid(seed: number): Corner {
  const random = rng(seed);
  const values = Array.from({ length: CELLS ** 3 }, random);
  return (x, y, z) =>
    values[(x % CELLS) + CELLS * ((y % CELLS) + CELLS * (z % CELLS))]!;
}
function blendCorners(corner: Corner, [x, y, z]: [number, number, number]) {
  const [x0, y0, z0] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const u = smoothstep(x - x0, 0, 1);
  const v = smoothstep(y - y0, 0, 1);
  const w = smoothstep(z - z0, 0, 1);
  const edge = (dy: number, dz: number) =>
    lerp(corner(x0, y0 + dy, z0 + dz), corner(x0 + 1, y0 + dy, z0 + dz), u);
  const face = (dz: number) => lerp(edge(0, dz), edge(1, dz), v);
  return lerp(face(0), face(1), w);
}
function createNoiseTexture() {
  const corner = randomGrid(99);
  const data = new Uint8Array(SIZE ** 3);
  data.forEach((_, i) => {
    const x = i % SIZE;
    const y = Math.floor(i / SIZE) % SIZE;
    const z = Math.floor(i / SIZE ** 2);
    data[i] =
      BYTE *
      blendCorners(corner, [
        x / TEXELS_PER_CELL,
        y / TEXELS_PER_CELL,
        z / TEXELS_PER_CELL,
      ]);
  });
  const texture = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE);
  texture.format = THREE.RedFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}
/**
 * Smooth noise from -1 to 1 with one cell per unit. It is a texture, because
 * software renderers hang when they compile calculated noise inside a loop.
 */
export function createSmoothNoise() {
  const texture = createNoiseTexture();
  return {
    at: (position: Node<"vec3">) =>
      texture3D(texture, position.div(CELLS), 0).r.mul(2).sub(1),
    dispose: () => texture.dispose(),
  };
}
export type SmoothNoise = ReturnType<typeof createSmoothNoise>;
