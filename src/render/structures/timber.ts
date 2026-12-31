import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
/** Metres of wood that one copy of the texture covers. */
const TEXTURE_SIZE = 1.3;
const POINT_HEIGHT = 0.16;
type Axis = 0 | 1 | 2;
export type Board = {
  size: THREE.Vector3Tuple;
  at: THREE.Vector3Tuple;
  /** Turns around x, y and z. */
  turn?: THREE.Vector3Tuple;
};
/** Lets the grain follow the longest side. Every board shows another part of it. */
function grain(geometry: THREE.BufferGeometry, long: Axis, shift: number) {
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  const others = [0, 1, 2].filter((axis) => axis !== long);
  for (let i = 0; i < position.count; i++) {
    const across = others.reduce(
      (sum, axis) => sum + position.getComponent(i, axis),
      0,
    );
    uv.setXY(
      i,
      across / TEXTURE_SIZE + shift,
      position.getComponent(i, long) / TEXTURE_SIZE + shift * 1.7,
    );
  }
  return geometry;
}
const shiftOf = ([x, y, z]: THREE.Vector3Tuple) =>
  (Math.abs(Math.sin(x * 12.9 + y * 78.2 + z * 37.7)) * 43.7) % 1;
function place(
  geometry: THREE.BufferGeometry,
  { at, turn = [0, 0, 0] }: Omit<Board, "size">,
) {
  const rotation = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(...turn),
  );
  return geometry.applyMatrix4(rotation).translate(...at);
}
export function board({ size, at, turn }: Board) {
  const long = size.indexOf(Math.max(...size)) as Axis;
  const box = new THREE.BoxGeometry(...size).toNonIndexed();
  return place(grain(box, long, shiftOf(at)), { at, turn });
}
/** An upright plank with a pointed top. `at` is the middle of its foot. */
export function picket(
  [width, height, depth]: THREE.Vector3Tuple,
  at: THREE.Vector3Tuple,
) {
  const half = width / 2;
  const outline = new THREE.Shape([
    new THREE.Vector2(-half, 0),
    new THREE.Vector2(half, 0),
    new THREE.Vector2(half, height - POINT_HEIGHT),
    new THREE.Vector2(0, height),
    new THREE.Vector2(-half, height - POINT_HEIGHT),
  ]);
  const plank = new THREE.ExtrudeGeometry(outline, {
    depth,
    bevelEnabled: false,
  }).translate(0, 0, -depth / 2);
  return place(grain(plank, 1, shiftOf(at)), { at });
}
export function pole(
  [radius, length]: [number, number],
  spot: Omit<Board, "size">,
) {
  const cylinder = new THREE.CylinderGeometry(radius, radius, length, 12);
  return place(grain(cylinder.toNonIndexed(), 1, shiftOf(spot.at)), spot);
}
/** A sharpened stake. `at` is its middle. */
export function stake(
  [radius, length]: [number, number],
  spot: Omit<Board, "size">,
) {
  const cone = new THREE.ConeGeometry(radius, length, 7);
  return place(grain(cone.toNonIndexed(), 1, shiftOf(spot.at)), spot);
}
/** A body that turns around the Y axis, from its outline of [radius, height]. */
export function turned(outline: [number, number][], at: THREE.Vector3Tuple) {
  const points = outline.map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(points, 20).toNonIndexed().translate(...at);
}
export function join(parts: THREE.BufferGeometry[]) {
  const joined = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return joined;
}
