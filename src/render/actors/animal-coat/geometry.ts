import * as THREE from "three";
import type { Node } from "three/webgpu";
import { attribute } from "three/tsl";
import type { AnimalBody } from "./wardrobe";
/** Source attribute of the library, name in the packed buffer and number of values. */
const PARTS = [
  ["position", "position", 3],
  ["normal", "normal", 3],
  ["aComb", "coatComb", 3],
  ["skinIndex", "coatBones", 4],
  ["skinWeight", "coatWeights", 4],
  ["aTint", "coatTint", 4],
  ["aCoat", "coatShape", 4],
  ["aSurf", "coatSurface", 4],
] as const;
const VALUES_PER_VERTEX = PARTS.reduce((sum, [, , size]) => sum + size, 0);
type Packed = {
  base: THREE.BufferGeometry;
  shells: Map<number, THREE.InstancedBufferGeometry>;
};
/** Animals of one look share their arrays in the library, so they share one buffer here. */
const packedByPositions = new WeakMap<ArrayLike<number>, Packed>();
/** WebGPU allows eight vertex buffers. The coat needs more attributes, so one buffer holds all. */
function pack(source: THREE.BufferGeometry) {
  const vertexCount = source.getAttribute("position").count;
  const values = new Float32Array(vertexCount * VALUES_PER_VERTEX);
  const buffer = new THREE.InterleavedBuffer(values, VALUES_PER_VERTEX);
  const geometry = new THREE.BufferGeometry();
  let offset = 0;
  for (const [from, to, size] of PARTS) {
    const { array } = source.getAttribute(from);
    for (let vertex = 0; vertex < vertexCount; vertex++)
      for (let part = 0; part < size; part++)
        values[vertex * VALUES_PER_VERTEX + offset + part] =
          array[vertex * size + part]!;
    geometry.setAttribute(
      to,
      new THREE.InterleavedBufferAttribute(buffer, size, offset),
    );
    offset += size;
  }
  geometry.setIndex(source.getIndex());
  geometry.boundingSphere = source.boundingSphere;
  return geometry;
}
function packedOf({ geometry }: AnimalBody) {
  const { array } = geometry.getAttribute("position");
  let packed = packedByPositions.get(array);
  if (!packed) {
    packed = { base: pack(geometry), shells: new Map() };
    packedByPositions.set(array, packed);
  }
  return packed;
}
export const skinGeometry = (body: AnimalBody) => packedOf(body).base;
/** The layers of fur are instances of the whole skin. */
export function furGeometry(body: AnimalBody) {
  const { base, shells } = packedOf(body);
  const count = body.shellGeometry.instanceCount;
  let geometry = shells.get(count);
  if (!geometry) {
    geometry = new THREE.InstancedBufferGeometry();
    for (const [name, values] of Object.entries(base.attributes))
      geometry.setAttribute(name, values);
    geometry.setIndex(base.getIndex());
    geometry.boundingSphere = base.boundingSphere;
    geometry.instanceCount = count;
    shells.set(count, geometry);
  }
  return geometry;
}
const vec3Attribute = (name: string) =>
  attribute(name, "vec3") as unknown as Node<"vec3">;
const vec4Attribute = (name: string) =>
  attribute(name, "vec4") as unknown as Node<"vec4">;
export const restPosition = /*@__PURE__*/ vec3Attribute("position");
export const restNormal = /*@__PURE__*/ vec3Attribute("normal");
/** Direction in which the hair lies. */
export const comb = /*@__PURE__*/ vec3Attribute("coatComb");
export const bones = /*@__PURE__*/ vec4Attribute("coatBones");
export const boneWeights = /*@__PURE__*/ vec4Attribute("coatWeights");
/** Colour, and the number of the surface in alpha. */
export const tint = /*@__PURE__*/ vec4Attribute("coatTint");
/** y: distance to a mark, z: hair length in metres, w: share of overlapping skins. */
export const shape = /*@__PURE__*/ vec4Attribute("coatShape");
/** x: gloss, y: feature size, z: agouti bands, w: pale undercoat. */
export const surface = /*@__PURE__*/ vec4Attribute("coatSurface");
