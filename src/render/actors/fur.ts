import * as THREE from "three";
import { rng } from "../../domain/math";
export type FurPatch = {
  count: number;
  grows: (point: THREE.Vector3) => boolean;
  /** Shortest and longest lock in metres. */
  length: [number, number];
  width: number;
};
const SEGMENTS = 3;
const POINTS_PER_RING = 3;
const RING_EDGES = [
  [0, 1],
  [1, 2],
  [2, 0],
] as const;
/**
 * Grows hanging locks out of a skinned surface. Every lock copies the skin
 * weights of the vertex it grows from, so the fur follows the body.
 */
export function growFur(surface: THREE.BufferGeometry, patches: FurPatch[]) {
  const random = rng(77);
  const position = surface.getAttribute("position"),
    normal = surface.getAttribute("normal"),
    skinIndex = surface.getAttribute("skinIndex"),
    skinWeight = surface.getAttribute("skinWeight");
  const positions: number[] = [],
    colors: number[] = [],
    skinIndices: number[] = [],
    skinWeights: number[] = [],
    indices: number[] = [];
  const root = new THREE.Vector3(),
    heading = new THREE.Vector3(),
    side = new THREE.Vector3(),
    ridge = new THREE.Vector3();
  const growLock = (vertex: number, patch: FurPatch) => {
    const [shortest, longest] = patch.length;
    const step = (shortest + random() * (longest - shortest)) / SEGMENTS;
    const shade = 0.45 + random() * 0.75;
    root.fromBufferAttribute(position, vertex);
    heading
      .fromBufferAttribute(normal, vertex)
      .multiplyScalar(0.75)
      .add({ x: random() - 0.5, y: -0.55, z: random() - 0.5 })
      .normalize();
    side.set(heading.z, 0, -heading.x);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    side.normalize();
    const first = positions.length / 3;
    for (let ring = 0; ring <= SEGMENTS; ring++) {
      const half = patch.width * (1 - (ring / SEGMENTS) * 0.9);
      ridge.crossVectors(side, heading);
      for (const [across, up] of [
        [half, 0],
        [0, half * 0.7],
        [-half, 0],
      ] as const) {
        positions.push(
          root.x + side.x * across + ridge.x * up,
          root.y + side.y * across + ridge.y * up,
          root.z + side.z * across + ridge.z * up,
        );
        const tip = shade * (0.55 + (0.6 * ring) / SEGMENTS);
        colors.push(tip, tip, tip);
        for (let i = 0; i < 4; i++) {
          skinIndices.push(skinIndex.getComponent(vertex, i));
          skinWeights.push(skinWeight.getComponent(vertex, i));
        }
      }
      root.addScaledVector(heading, step);
      heading.y -= 0.55;
      heading.normalize();
      if (ring === SEGMENTS) break;
      const base = first + ring * POINTS_PER_RING;
      for (const [p, q] of RING_EDGES)
        indices.push(
          base + p,
          base + q,
          base + q + POINTS_PER_RING,
          base + p,
          base + q + POINTS_PER_RING,
          base + p + POINTS_PER_RING,
        );
    }
  };
  for (const patch of patches) {
    const roots = Array.from({ length: position.count }, (_, i) => i).filter(
      (i) => patch.grows(root.fromBufferAttribute(position, i)),
    );
    for (let i = 0; i < patch.count; i++)
      growLock(roots[Math.floor(random() * roots.length)]!, patch);
  }
  const fur = new THREE.BufferGeometry();
  fur.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  fur.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  fur.setAttribute(
    "skinIndex",
    new THREE.Uint16BufferAttribute(skinIndices, 4),
  );
  fur.setAttribute(
    "skinWeight",
    new THREE.Float32BufferAttribute(skinWeights, 4),
  );
  fur.setIndex(indices);
  fur.computeVertexNormals();
  return fur;
}
