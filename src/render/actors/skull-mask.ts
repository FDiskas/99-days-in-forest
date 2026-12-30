import * as THREE from "three";
import { createBodyGeometry, type BodyPart } from "./body-mesh";
import { forestMaterial } from "../materials";
const BONE = new THREE.Color("#b8ab8c"),
  OLD_BONE = new THREE.Color("#7d6d52"),
  HOLLOW = new THREE.Color("#050403");
type Shape = Omit<BodyPart, "bone" | "color">;
const part = (color: THREE.Color, shape: Shape): BodyPart => ({
  bone: 0,
  color,
  blend: 0.01,
  ...shape,
});
/** A deer skull worn over the face. Coordinates are relative to the head joint. */
function skullParts(): BodyPart[] {
  const sides = ([-1, 1] as const).flatMap((side) => [
    part(BONE, {
      from: [side * 0.03, 0.128, 0.118],
      to: [side * 0.074, 0.112, 0.088],
      radii: [0.017, 0.02],
    }),
    part(HOLLOW, {
      from: [side * 0.047, 0.088, 0.118],
      to: [side * 0.054, 0.084, 0.112],
      radii: [0.022, 0.022],
      blend: 0.002,
    }),
    part(OLD_BONE, {
      from: [side * 0.066, 0.06, 0.092],
      to: [side * 0.03, 0.018, 0.158],
      radii: [0.014, 0.011],
    }),
    part(HOLLOW, {
      from: [side * 0.012, 0.028, 0.212],
      to: [side * 0.01, 0.012, 0.226],
      radii: [0.0085, 0.006],
      blend: 0.002,
    }),
    ...[0, 1, 2, 3].map((tooth) =>
      part(BONE, {
        from: [side * (0.026 - tooth * 0.003), 0.0, 0.135 + tooth * 0.018],
        to: [side * (0.026 - tooth * 0.003), -0.014, 0.137 + tooth * 0.018],
        radii: [0.0062, 0.004],
        blend: 0.004,
      }),
    ),
  ]);
  return [
    part(BONE, {
      from: [0, 0.15, 0.06],
      to: [0, 0.1, 0.092],
      radii: [0.076, 0.056],
      roughness: 0.0012,
    }),
    part(BONE, {
      from: [0, 0.085, 0.118],
      to: [0, 0.02, 0.215],
      radii: [0.043, 0.0185],
      roughness: 0.0012,
    }),
    ...sides,
  ];
}
function antlerParts(): BodyPart[] {
  return ([-1, 1] as const).flatMap((side) => {
    const at = (x: number, y: number, z: number): THREE.Vector3Tuple => [
      side * x,
      y,
      z,
    ];
    const beam = (
      from: THREE.Vector3Tuple,
      to: THREE.Vector3Tuple,
      radii: [number, number],
    ) => part(OLD_BONE, { from, to, radii, roughness: 0.0015 });
    return [
      beam(at(0.045, 0.19, 0.05), at(0.12, 0.3, 0.0), [0.0145, 0.0125]),
      beam(at(0.12, 0.3, 0.0), at(0.215, 0.385, 0.0), [0.0125, 0.011]),
      beam(at(0.215, 0.385, 0.0), at(0.235, 0.53, 0.05), [0.011, 0.0055]),
      beam(at(0.1, 0.27, 0.01), at(0.105, 0.35, 0.1), [0.01, 0.005]),
      beam(at(0.175, 0.35, 0.0), at(0.15, 0.46, 0.05), [0.01, 0.005]),
      beam(at(0.218, 0.41, 0.005), at(0.3, 0.46, 0.03), [0.0095, 0.005]),
    ];
  });
}
const SKULL_VOLUME = {
  bounds: new THREE.Box3(
    new THREE.Vector3(-0.12, -0.04, -0.04),
    new THREE.Vector3(0.12, 0.25, 0.26),
  ),
  cell: 0.0055,
};
const ANTLER_VOLUME = {
  bounds: new THREE.Box3(
    new THREE.Vector3(-0.34, 0.15, -0.05),
    new THREE.Vector3(0.34, 0.57, 0.14),
  ),
  cell: 0.0075,
};
let skull: THREE.BufferGeometry | undefined;
let antlers: THREE.BufferGeometry | undefined;
const boneMesh = (geometry: THREE.BufferGeometry) => {
  const mesh = new THREE.Mesh(
    geometry,
    forestMaterial({ vertexColors: true, roughness: 0.62 }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
export const createSkullMask = () =>
  boneMesh((skull ??= createBodyGeometry(skullParts(), SKULL_VOLUME)));
export const createAntlers = () =>
  boneMesh((antlers ??= createBodyGeometry(antlerParts(), ANTLER_VOLUME)));
