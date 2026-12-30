import * as THREE from "three";
export function grassGeometry() {
  const positions: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  for (let blade = 0; blade < 5; blade++) {
    const angle = (blade * Math.PI * 2) / 5,
      dx = Math.sin(angle),
      dz = Math.cos(angle),
      sideX = dz,
      sideZ = -dx;
    const h = 0.36 + Math.sin(blade * 2.1) * 0.12,
      lean = 0.16 + blade * 0.018,
      w = 0.035;
    const i = positions.length / 3;
    positions.push(
      -sideX * w,
      0,
      -sideZ * w,
      sideX * w,
      0,
      sideZ * w,
      dx * lean * 0.45 - sideX * w * 0.63,
      h * 0.55,
      dz * lean * 0.45 - sideZ * w * 0.63,
      dx * lean * 0.45 + sideX * w * 0.63,
      h * 0.55,
      dz * lean * 0.45 + sideZ * w * 0.63,
      dx * lean,
      h,
      dz * lean,
    );
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2, i + 2, i + 3, i + 4);
    for (let n = 0; n < 5; n++) normals.push(dx, 0.65, dz);
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  mesh.setIndex(indices);
  return mesh;
}
