import { WORLD_RADIUS } from "../domain/constants";
import { heightAt } from "../domain/math";
export function terrainData(seed: number, step = 5) {
  const extent = WORLD_RADIUS + 12,
    segments = Math.ceil((extent * 2) / step),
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
