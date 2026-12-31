import * as THREE from "three";
import type { Look } from "../domain/types";
import { bodyGeometry } from "./actors/adventurer-body";
import { PALETTE } from "./actors/body-pieces";
/** Metres: the middle of the picture and half of its height. */
const FRAME = { middle: 1.56, half: 0.42 } as const;
/** The picture shows the face a little from the side. */
const TURN = 0.55;
const TILT = 0.06;
const LIGHT = new THREE.Vector3(-0.45, 0.6, 0.7).normalize();
const SHADE = { darkest: 0.5, range: 0.62 } as const;
type Face = { corners: THREE.Vector3[]; depth: number; color: string };
function facesOf(look: Look): Face[] {
  const geometry = bodyGeometry(look, PALETTE.vest);
  geometry.rotateY(TURN).rotateX(TILT);
  const position = geometry.getAttribute("position");
  const paint = geometry.getAttribute("color");
  const faces = Array.from({ length: position.count / 3 }, (_, i): Face => {
    const corners = [0, 1, 2].map((j) =>
      new THREE.Vector3().fromBufferAttribute(position, i * 3 + j),
    );
    const normal = new THREE.Triangle(
      corners[0]!,
      corners[1]!,
      corners[2]!,
    ).getNormal(new THREE.Vector3());
    const light = SHADE.darkest + SHADE.range * Math.max(0, normal.dot(LIGHT));
    const color = new THREE.Color()
      .fromBufferAttribute(paint, i * 3)
      .multiplyScalar(light);
    return {
      corners: normal.z > 0 ? corners : [],
      depth: corners.reduce((sum, { z }) => sum + z, 0),
      color: color.getStyle(),
    };
  });
  geometry.dispose();
  return faces
    .filter(({ corners }) => corners.length)
    .sort((a, b) => a.depth - b.depth);
}
/** Draws the head and the shoulders of a main character without a graphics card. */
export function paintPortrait(canvas: HTMLCanvasElement, look: Look) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const { width, height } = canvas;
  const scale = height / 2 / FRAME.half;
  context.lineWidth = 0.8;
  context.lineJoin = "round";
  for (const { corners, color } of facesOf(look)) {
    context.beginPath();
    for (const { x, y } of corners)
      context.lineTo(
        width / 2 + x * scale,
        height / 2 - (y - FRAME.middle) * scale,
      );
    context.closePath();
    // The outline closes the hairlines between neighbouring faces.
    context.fillStyle = context.strokeStyle = color;
    context.fill();
    context.stroke();
  }
}
