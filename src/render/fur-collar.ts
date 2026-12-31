import * as THREE from "three";
import { rng } from "../domain/math";
import { LIMBS } from "./actors/adventurer-skeleton";
import { forestMaterial } from "./materials";
const LOCKS = 620;
const RADIUS = { across: 0.27, along: 0.185 } as const;
const DROP = 0.2;
let geometry: THREE.BufferGeometry | undefined;
/** Rows of fur locks that hang from the neck over the shoulders. */
function collarGeometry() {
  const random = rng(1207);
  const positions: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i < LOCKS; i++) {
    const angle = random() * Math.PI * 2;
    const row = Math.sqrt(random());
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const size = 0.42 + row * 0.62;
    const x = sin * RADIUS.across * size,
      z = cos * RADIUS.along * size;
    const y = 0.075 - row * row * DROP * (0.55 + 0.45 * Math.abs(cos));
    const length = 0.07 + random() * 0.07;
    const [dx, dy, dz] = [sin * 0.45, -0.8, cos * 0.5].map(
      (part) => part * length,
    ) as [number, number, number];
    const width = 0.018 + random() * 0.014;
    positions.push(
      x - cos * width,
      y,
      z + sin * width,
      x + cos * width,
      y,
      z - sin * width,
      x + dx,
      y + dy,
      z + dz,
    );
    const shade = 0.55 + random() * 0.6;
    for (const tone of [0.75, 0.75, 1.15])
      colors.push(shade * tone, shade * tone, shade * tone);
  }
  const fur = new THREE.BufferGeometry();
  fur.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  fur.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  fur.computeVertexNormals();
  return fur;
}
/** The visible part of a warm coat: thick fur around the shoulders. */
export class FurCollar {
  readonly object: THREE.Mesh;
  private readonly material = forestMaterial({
    color: "#7d6750",
    vertexColors: true,
    roughness: 1,
    side: THREE.DoubleSide,
  });
  constructor() {
    this.object = new THREE.Mesh(
      (geometry ??= collarGeometry()),
      this.material,
    );
    this.object.position.y = LIMBS.shoulderHeight + 0.03;
    this.object.castShadow = this.object.receiveShadow = true;
  }
  dispose() {
    this.material.dispose();
  }
}
