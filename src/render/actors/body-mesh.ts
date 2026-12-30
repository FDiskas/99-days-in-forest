import * as THREE from "three";
/** A capsule with two radii that belongs to one bone and carries one colour. */
export type BodyPart = {
  bone: number;
  from: THREE.Vector3Tuple;
  to: THREE.Vector3Tuple;
  radii: [number, number];
  color: THREE.Color;
  /** Depth of folds and creases in metres. */
  roughness?: number;
  /** Flattens the part along Z. 1 is round. */
  depth?: number;
  /** How softly the part melts into its neighbours, in metres. */
  blend?: number;
};
export type BodyVolume = { bounds: THREE.Box3; cell: number };
type Grid = { size: THREE.Vector3; origin: THREE.Vector3; cell: number };
const DEFAULT_BLEND = 0.035;
const WEIGHT_FALLOFF = 0.028;
const CORNERS = Array.from({ length: 8 }, (_, i) => [
  i & 1,
  (i >> 1) & 1,
  (i >> 2) & 1,
]) as [number, number, number][];
const EDGES = CORNERS.flatMap((_, a) =>
  [1, 2, 4].filter((bit) => !(a & bit)).map((bit) => [a, a | bit] as const),
);
function partDistance(part: BodyPart, x: number, y: number, z: number) {
  const [ax, ay, az] = part.from;
  const [bx, by, bz] = part.to;
  const depth = part.depth ?? 1;
  const dx = bx - ax,
    dy = by - ay,
    dz = (bz - az) / depth;
  const px = x - ax,
    py = y - ay,
    pz = (z - az) / depth;
  const lengthSquared = dx * dx + dy * dy + dz * dz;
  const along = lengthSquared
    ? Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / lengthSquared))
    : 0;
  const radius = part.radii[0] + (part.radii[1] - part.radii[0]) * along;
  const gap = Math.hypot(px - dx * along, py - dy * along, pz - dz * along);
  const folds = part.roughness
    ? part.roughness *
      (Math.sin(x * 41 + y * 23) * Math.sin(y * 57 - z * 31) +
        0.5 * Math.sin(y * 118 + x * 67) * Math.sin(z * 93))
    : 0;
  return (gap - radius) * Math.min(1, depth) - folds;
}
const smoothMin = (a: number, b: number, blend: number) => {
  const h = Math.max(blend - Math.abs(a - b), 0) / blend;
  return Math.min(a, b) - h * h * blend * 0.25;
};
/** Beyond this gap a part cannot change the surface. */
const PART_MARGIN = DEFAULT_BLEND + 0.03;
function partBounds({ from, to, radii, depth = 1 }: BodyPart) {
  const reach = Math.max(...radii) * Math.max(1, depth) + PART_MARGIN;
  return new THREE.Box3()
    .setFromPoints([new THREE.Vector3(...from), new THREE.Vector3(...to)])
    .expandByScalar(reach);
}
function sampleField(parts: BodyPart[], { size, origin, cell }: Grid) {
  const field = new Float32Array(size.x * size.y * size.z).fill(1);
  const first = new THREE.Vector3(),
    last = new THREE.Vector3();
  for (const part of parts) {
    const { min, max } = partBounds(part);
    first.copy(min).sub(origin).divideScalar(cell).floor().clampScalar(0, 1e4);
    last.copy(max).sub(origin).divideScalar(cell).ceil().min(size);
    for (let z = first.z; z < last.z; z++)
      for (let y = first.y; y < last.y; y++)
        for (let x = first.x; x < last.x; x++) {
          const i = x + size.x * (y + size.y * z);
          field[i] = smoothMin(
            field[i]!,
            partDistance(
              part,
              origin.x + x * cell,
              origin.y + y * cell,
              origin.z + z * cell,
            ),
            part.blend ?? DEFAULT_BLEND,
          );
        }
  }
  return field;
}
/** Naive surface nets: one vertex per crossed cell, one quad per crossed edge. */
function extractSurface(field: Float32Array, { size, origin, cell }: Grid) {
  const indexOf = (x: number, y: number, z: number) =>
    x + size.x * (y + size.y * z);
  const vertexAt = new Int32Array(field.length).fill(-1);
  const positions: number[] = [];
  const indices: number[] = [];
  for (let z = 0; z < size.z - 1; z++)
    for (let y = 0; y < size.y - 1; y++)
      for (let x = 0; x < size.x - 1; x++) {
        const isInside = field[indexOf(x, y, z)]! < 0;
        if (
          CORNERS.every(
            ([cx, cy, cz]) =>
              field[indexOf(x + cx, y + cy, z + cz)]! < 0 === isInside,
          )
        )
          continue;
        const values = CORNERS.map(
          ([cx, cy, cz]) => field[indexOf(x + cx, y + cy, z + cz)]!,
        );
        const point = new THREE.Vector3();
        let crossings = 0;
        for (const [a, b] of EDGES) {
          const va = values[a]!,
            vb = values[b]!;
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          const from = CORNERS[a]!,
            to = CORNERS[b]!;
          point.x += from[0] + (to[0] - from[0]) * t;
          point.y += from[1] + (to[1] - from[1]) * t;
          point.z += from[2] + (to[2] - from[2]) * t;
          crossings++;
        }
        point.divideScalar(crossings);
        vertexAt[indexOf(x, y, z)] = positions.length / 3;
        positions.push(
          origin.x + (x + point.x) * cell,
          origin.y + (y + point.y) * cell,
          origin.z + (z + point.z) * cell,
        );
      }
  const quad = (corners: number[], isFlipped: boolean) => {
    const [a, b, c, d] = corners as [number, number, number, number];
    if (Math.min(a, b, c, d) < 0) return;
    indices.push(...(isFlipped ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
  };
  for (let z = 1; z < size.z - 1; z++)
    for (let y = 1; y < size.y - 1; y++)
      for (let x = 1; x < size.x - 1; x++) {
        const isInside = field[indexOf(x, y, z)]! < 0;
        const v = (dx: number, dy: number, dz: number) =>
          vertexAt[indexOf(x - dx, y - dy, z - dz)]!;
        if (isInside !== field[indexOf(x + 1, y, z)]! < 0)
          quad([v(0, 1, 1), v(0, 0, 1), v(0, 0, 0), v(0, 1, 0)], !isInside);
        if (isInside !== field[indexOf(x, y + 1, z)]! < 0)
          quad([v(1, 0, 1), v(1, 0, 0), v(0, 0, 0), v(0, 0, 1)], !isInside);
        if (isInside !== field[indexOf(x, y, z + 1)]! < 0)
          quad([v(1, 1, 0), v(0, 1, 0), v(0, 0, 0), v(1, 0, 0)], !isInside);
      }
  return { positions, indices };
}
/** Colours and skin weights come from the parts next to each vertex. */
function paintAndBind(parts: BodyPart[], positions: number[]) {
  const count = positions.length / 3;
  const colors = new Float32Array(count * 3);
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const [x, y, z] = positions.slice(i * 3, i * 3 + 3) as THREE.Vector3Tuple;
    const gaps = parts.map((part) => partDistance(part, x, y, z));
    const nearest = Math.min(...gaps);
    const weights = new Map<number, number>();
    gaps.forEach((gap, p) => {
      const { bone } = parts[p]!;
      const weight = Math.exp((nearest - gap) / WEIGHT_FALLOFF);
      weights.set(bone, Math.max(weights.get(bone) ?? 0, weight));
    });
    const strongest = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = strongest.reduce((sum, [, weight]) => sum + weight, 0);
    strongest.forEach(([bone, weight], slot) => {
      skinIndices[i * 4 + slot] = bone;
      skinWeights[i * 4 + slot] = weight / total;
    });
    const grime =
      0.82 +
      0.18 * Math.sin(x * 63 + y * 29) * Math.sin(y * 47 + z * 71) -
      0.22 * Math.max(0, 0.5 - y);
    color
      .copy(parts[gaps.indexOf(nearest)]!.color)
      .multiplyScalar(grime)
      .toArray(colors, i * 3);
  }
  return { colors, skinIndices, skinWeights };
}
/** Melts the parts into one seamless, skinned body. */
export function createBodyGeometry(
  parts: BodyPart[],
  { bounds, cell }: BodyVolume,
) {
  const size = bounds
    .getSize(new THREE.Vector3())
    .divideScalar(cell)
    .ceil()
    .addScalar(1);
  const grid = { size, origin: bounds.min, cell };
  const { positions, indices } = extractSurface(sampleField(parts, grid), grid);
  const { colors, skinIndices, skinWeights } = paintAndBind(parts, positions);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndices, 4));
  geometry.setAttribute(
    "skinWeight",
    new THREE.BufferAttribute(skinWeights, 4),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
