import { WORLD_RADIUS } from "../domain/constants";
import { heightAt } from "../domain/math";
const STEP = 5;
const EXTENT = WORLD_RADIUS + 12;
const SEGMENTS = Math.ceil((EXTENT * 2) / STEP);
const CELL = (EXTENT * 2) / SEGMENTS;
/** Height of the drawn ground. Its flat triangles differ a little from the hills. */
export function terrainHeight(x: number, z: number, seed: number) {
  const column = Math.floor((x + EXTENT) / CELL),
    row = Math.floor((z + EXTENT) / CELL);
  const across = (x + EXTENT) / CELL - column,
    along = (z + EXTENT) / CELL - row;
  const corner = (dx: number, dz: number) =>
    heightAt((column + dx) * CELL - EXTENT, (row + dz) * CELL - EXTENT, seed);
  const right = corner(1, 0),
    front = corner(0, 1);
  if (across + along <= 1) {
    const base = corner(0, 0);
    return base + across * (right - base) + along * (front - base);
  }
  const far = corner(1, 1);
  return far + (1 - across) * (front - far) + (1 - along) * (right - far);
}
export function terrainData(seed: number) {
  const extent = EXTENT,
    segments = SEGMENTS,
    side = segments + 1;
  const positions = new Float32Array(side * side * 3),
    indices = new Uint32Array(segments * segments * 6),
    uvs = new Float32Array(side * side * 2);
  let p = 0,
    u = 0,
    i = 0;
  for (let z = 0; z <= segments; z++)
    for (let x = 0; x <= segments; x++) {
      const wx = (x / segments) * extent * 2 - extent,
        wz = (z / segments) * extent * 2 - extent;
      positions[p++] = wx;
      positions[p++] = heightAt(wx, wz, seed);
      positions[p++] = wz;
      uvs[u++] = wx / 2.2;
      uvs[u++] = wz / 2.2;
    }
  for (let z = 0; z < segments; z++)
    for (let x = 0; x < segments; x++) {
      const a = z * side + x,
        b = a + 1,
        c = a + side,
        d = c + 1;
      indices[i++] = a;
      indices[i++] = c;
      indices[i++] = b;
      indices[i++] = b;
      indices[i++] = c;
      indices[i++] = d;
    }
  return { positions, indices, uvs };
}
