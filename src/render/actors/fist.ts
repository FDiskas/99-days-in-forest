import * as THREE from "three";
import { createBodyGeometry, type BodyPart } from "./body-mesh";
import { PLAYER_OUTFIT } from "./human-rig";
import { forestMaterial } from "../materials";
const SKIN = new THREE.Color(PLAYER_OUTFIT.skin);
const SLEEVE = new THREE.Color(PLAYER_OUTFIT.sleeves);
const FINGER_BLEND = 0.007;
const VOLUME = {
  bounds: new THREE.Box3(
    new THREE.Vector3(-0.09, -0.46, -0.11),
    new THREE.Vector3(0.34, 0.1, 0.52),
  ),
  cell: 0.0065,
};
/** One finger curls around a handle that runs along the Y axis. */
function finger(index: number): BodyPart[] {
  const y = 0.042 - index * 0.026;
  const length = index === 3 ? 0.85 : 1;
  const joints: THREE.Vector3Tuple[] = [
    [0.046, y, -0.018],
    [0.018, y + 0.002, -0.05 * length],
    [-0.026, y, -0.042 * length],
    [-0.036, y - 0.002, -0.004],
  ];
  return joints.slice(1).map((to, i) => ({
    bone: 0,
    from: joints[i]!,
    to,
    radii: [0.0145 - i * 0.0012, 0.0135 - i * 0.0012],
    color: SKIN,
    blend: FINGER_BLEND,
  }));
}
const bone = (
  from: THREE.Vector3Tuple,
  to: THREE.Vector3Tuple,
  look: Pick<BodyPart, "radii" | "color" | "roughness" | "blend">,
): BodyPart => ({ bone: 0, from, to, ...look });
let geometry: THREE.BufferGeometry | undefined;
const fistGeometry = () =>
  (geometry ??= createBodyGeometry(
    [
      ...[0, 1, 2, 3].flatMap(finger),
      bone([0.044, 0.03, 0.006], [0.046, -0.034, 0.012], {
        radii: [0.027, 0.025],
        color: SKIN,
      }),
      bone([0.036, 0.004, 0.034], [0.002, 0.034, 0.042], {
        radii: [0.018, 0.0155],
        color: SKIN,
        blend: 0.012,
      }),
      bone([0.002, 0.034, 0.042], [-0.032, 0.04, 0.02], {
        radii: [0.0155, 0.0125],
        color: SKIN,
        blend: FINGER_BLEND,
      }),
      bone([0.052, -0.02, 0.03], [0.085, -0.085, 0.115], {
        radii: [0.027, 0.029],
        color: SKIN,
      }),
      bone([0.083, -0.08, 0.108], [0.095, -0.105, 0.14], {
        radii: [0.041, 0.044],
        color: SLEEVE,
        roughness: 0.002,
        blend: FINGER_BLEND,
      }),
      bone([0.095, -0.105, 0.14], [0.22, -0.33, 0.42], {
        radii: [0.043, 0.07],
        color: SLEEVE,
        roughness: 0.004,
      }),
    ],
    VOLUME,
  ));
/** The right fist and sleeve of the first person view, closed around a handle. */
export function createFist() {
  const mesh = new THREE.Mesh(
    fistGeometry().clone(),
    forestMaterial({ vertexColors: true, roughness: 0.8 }),
  );
  mesh.castShadow = true;
  return mesh;
}
