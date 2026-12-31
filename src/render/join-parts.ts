import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
function indexed(geometry: THREE.BufferGeometry) {
  const { count } = geometry.getAttribute("position");
  if (!geometry.index)
    geometry.setIndex(Array.from({ length: count }, (_, i) => i));
  return geometry;
}
/**
 * Joins the meshes of a rigid model, so that it needs one draw call for each material
 * instead of one for each part. The parts are used up.
 */
export function joinParts(model: THREE.Object3D) {
  model.updateMatrixWorld(true);
  const toModel = model.matrixWorld.clone().invert();
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  model.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const { geometry, material, matrixWorld } = part as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.Material
    >;
    const placed = indexed(geometry).applyMatrix4(
      toModel.clone().multiply(matrixWorld),
    );
    byMaterial.set(material, [...(byMaterial.get(material) ?? []), placed]);
  });
  const joined = new THREE.Group();
  for (const [material, geometries] of byMaterial) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.castShadow = mesh.receiveShadow = true;
    joined.add(mesh);
  }
  return joined;
}
