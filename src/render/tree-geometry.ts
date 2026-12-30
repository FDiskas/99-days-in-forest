import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng } from "../domain/math";
import type { TreeKind } from "../domain/types";

/** Points every leaf normal out of the crown, so light wraps around the tree. */
function shadeAsCrown(foliage: THREE.BufferGeometry) {
  const position = foliage.getAttribute("position"),
    normal = foliage.getAttribute("normal");
  const outward = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    outward.fromBufferAttribute(position, i).setY(0);
    outward.y = 0.35 + outward.length() * 0.45;
    normal.setXYZ(i, ...outward.normalize().toArray());
  }
}
// Branch cards carry a photographed needle alpha mask and never use transparent sorting.
// Build two reusable geometries per species. Only nearby tiles draw the dense boughs.
export function geometryFor(kind: TreeKind, detail = true) {
  const random = rng(kind === "pine" ? 310 : kind === "spruce" ? 412 : 510);
  const height = kind === "pine" ? 13 : kind === "spruce" ? 11.5 : 10.5;
  const woody: THREE.BufferGeometry[] = [];
  const foliage: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const branch = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    r1: number,
    r2: number,
  ) => {
    const direction = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(
      r2,
      r1,
      direction.length(),
      detail ? 7 : 4,
    );
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        up,
        direction.clone().normalize(),
      ),
    );
    g.translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
    woody.push(g);
  };
  const trunk = new THREE.CylinderGeometry(
    0.018,
    0.38,
    height,
    detail ? 12 : 7,
    5,
  );
  const position = trunk.attributes.position!;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) + height / 2,
      a = Math.atan2(position.getZ(i), position.getX(i));
    const flare =
      1 + 0.15 * Math.sin(a * 5 + y * 0.35) + 0.12 * Math.cos(a * 3);
    position.setXYZ(
      i,
      position.getX(i) * flare + 0.15 * Math.sin(y * 0.28),
      y,
      position.getZ(i) * flare,
    );
  }
  trunk.computeVertexNormals();
  // Repeat bark up the trunk rather than stretching one photo over 13 metres.
  const uv = trunk.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 5);
  woody.push(trunk);
  if (detail)
    for (let j = 0; j < 5; j++) {
      const a = j * 1.256 + random() * 0.4;
      branch(
        new THREE.Vector3(0, 0.35, 0),
        new THREE.Vector3(Math.cos(a) * 1.0, 0.07, Math.sin(a) * 1.0),
        0.15,
        0.025,
      );
    }
  const layers = detail ? 13 : 10,
    broad = kind === "birch";
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1),
      y =
        (broad ? 4.7 : kind === "pine" ? 4.2 : 1.75) +
        (height - (broad ? 5.2 : kind === "pine" ? 4.5 : 1.95)) * t;
    const count = Math.max(2, Math.round((detail ? 6 : 4) * (1 - t * 0.58)));
    for (let j = 0; j < count; j++) {
      const a = (j * Math.PI * 2) / count + i * 2.39 + random() * 0.45;
      const len =
        (broad ? 2.45 : kind === "pine" ? 3.0 : 3.3) * Math.pow(1 - t, 0.62) +
        0.5;
      const start = new THREE.Vector3(0.13 * Math.sin(y * 0.28), y, 0);
      const end = new THREE.Vector3(
        Math.cos(a) * len,
        y + (broad ? 0.8 : kind === "pine" ? 0.22 : -0.37) + random() * 0.32,
        Math.sin(a) * len,
      );
      if (detail) branch(start, end, 0.058 * (1 - t) + 0.014, 0.009);
      // Cards oriented along the branch, cross-tilted for natural silhouette from above and below.
      const along = end.clone().sub(start).normalize();
      const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      const normal = new THREE.Vector3().crossVectors(side, along).normalize();
      const center = start.clone().lerp(end, 0.62);
      const width = (broad ? 1.35 : kind === "pine" ? 0.8 : 1.15) * len;
      for (let k = 0; k < (detail ? 4 : 3); k++) {
        const card = new THREE.PlaneGeometry(width, len * 1.05, 1, 1);
        const angle = (k - (detail ? 1.5 : 1)) * 0.73;
        const axis = side
          .clone()
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(normal, Math.sin(angle));
        const z = new THREE.Vector3().crossVectors(axis, along).normalize();
        card.applyMatrix4(new THREE.Matrix4().makeBasis(axis, along, z));
        card.translate(
          center.x + Math.cos(a) * ((k % 2) * 0.28 - 0.14) * len,
          center.y + 0.1 * k,
          center.z + Math.sin(a) * ((k % 2) * 0.28 - 0.14) * len,
        );
        foliage.push(card);
      }
    }
  }
  const leader = Math.PI / 3;
  for (let k = 0; k < 3; k++) {
    const tip = new THREE.PlaneGeometry(0.55, 1.3);
    tip.rotateY(k * leader);
    tip.translate(0.15 * Math.sin(height * 0.28), height - 0.05, 0);
    foliage.push(tip);
  }
  const result = {
    trunk: mergeGeometries(woody)!,
    foliage: mergeGeometries(foliage)!,
  };
  for (const g of [...woody, ...foliage]) g.dispose();
  shadeAsCrown(result.foliage);
  return result;
}
