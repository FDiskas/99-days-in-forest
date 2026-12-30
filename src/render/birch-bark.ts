import * as THREE from "three";
import { rng } from "../domain/math";
const SIZE = 256;
function texture(canvas: HTMLCanvasElement, colorSpace: string) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = colorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}
/** Pale peeling bark with irregular dark lenticels and a few black scars. */
export function birchBarkMaps(seed: number) {
  const random = rng(seed);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#b9b4a4";
  context.fillRect(0, 0, SIZE, SIZE);
  /** Draws twice around the seam, so that the texture repeats without a line. */
  const stroke = (x: number, y: number, width: number, height: number) => {
    for (const shift of [0, -SIZE]) {
      context.beginPath();
      context.ellipse(
        x + shift,
        y,
        width / 2,
        height / 2,
        (random() - 0.5) * 0.08,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
  };
  for (let i = 0; i < 260; i++) {
    const tone = 140 + random() * 75;
    context.fillStyle = `rgba(${tone},${tone * 0.97},${tone * 0.88},0.16)`;
    stroke(
      random() * SIZE,
      random() * SIZE,
      40 + random() * 90,
      3 + random() * 14,
    );
  }
  for (let i = 0; i < 95; i++) {
    context.fillStyle = `rgba(38,32,27,${0.35 + random() * 0.5})`;
    stroke(
      random() * SIZE,
      random() * SIZE,
      6 + random() * 34,
      1 + random() * 2.6,
    );
  }
  for (let i = 0; i < 5; i++) {
    context.fillStyle = "rgba(22,18,16,0.85)";
    const x = random() * SIZE,
      y = random() * SIZE;
    for (let j = 0; j < 7; j++)
      stroke(
        x + (random() - 0.5) * 26,
        y + (random() - 0.5) * 12,
        12 + random() * 26,
        3 + random() * 9,
      );
  }
  return { map: texture(canvas, THREE.SRGBColorSpace) };
}
