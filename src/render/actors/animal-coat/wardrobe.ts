import * as THREE from "three";
import type { Animal } from "procedural-animals";
type Uniform<T> = { value: T };
/** Values that the library changes for every single animal while it moves. */
export type CoatUniforms = {
  uShells: Uniform<number>;
  uShellsOn: Uniform<number>;
  uFurScale: Uniform<number>;
  uFurForce: Uniform<THREE.Vector3>;
  uFurRaise: Uniform<number>;
  uRaiseLen: Uniform<THREE.Vector2>;
  uClumpLen: Uniform<THREE.Vector2>;
  uTime: Uniform<number>;
  uWind: Uniform<number>;
  uUnder: Uniform<number>;
  uFill: Uniform<number>;
  uStrandDensity: Uniform<number>;
  uClumpDensity: Uniform<number>;
  uMarkColor: Uniform<THREE.Color>;
  uNoseRough: Uniform<number>;
  uNoseMarks: Uniform<number>;
  uNoseTint: Uniform<number>;
  uSkinScatter: Uniform<THREE.Vector4>;
  uSkinTrans: Uniform<THREE.Vector2>;
  uShellShadowRoot: Uniform<number>;
  uSeam: Uniform<THREE.Vector2>;
  uPaintEyes: Uniform<number>;
  uBaseTone: Uniform<THREE.Vector3>;
  uEyes: Uniform<THREE.Vector4[]>;
  uEyeTint: Uniform<THREE.Color[]>;
};
export type EyeUniforms = {
  uPupil: Uniform<number>;
  uBlink: Uniform<number>;
  uLidColor: Uniform<THREE.Color>;
  uIrisIn: Uniform<THREE.Color>;
  uIrisMid: Uniform<THREE.Color>;
  uIrisHi: Uniform<THREE.Color>;
  uIrisOut: Uniform<THREE.Color>;
  uSclera: Uniform<THREE.Color>;
  uLimbus: Uniform<number>;
};
export type EyeFrame = {
  uSocketInv: Uniform<THREE.Matrix4>;
  uIrisZ: Uniform<number>;
  uIrisR: Uniform<number>;
  uLensR: Uniform<number>;
  uLensD: Uniform<number>;
  uLensOff: Uniform<number>;
  uLidTravel: Uniform<number>;
};
type EyeMesh = THREE.Mesh<
  THREE.BufferGeometry,
  THREE.MeshPhysicalMaterial,
  THREE.Object3DEventMap
> & { userData: { own: EyeFrame } };
/** The part of the library's render object that this game uses. It has no public types. */
export type AnimalBody = {
  base: THREE.Mesh;
  shells: THREE.Mesh;
  fins: THREE.Mesh;
  eyes: EyeMesh[];
  uniforms: CoatUniforms;
  eyeUniforms: EyeUniforms;
  dqs: { tex: THREE.DataTexture };
  geometry: THREE.BufferGeometry;
  shellGeometry: THREE.InstancedBufferGeometry;
};
export const bodyOf = (animal: Animal) =>
  (animal as unknown as { render: AnimalBody }).render;
const BODY_KEY = "animalBody";
/** Shared shaders find the values of the animal that is being drawn through its mesh. */
export const attachBody = (mesh: THREE.Object3D, body: AnimalBody) => {
  mesh.userData[BODY_KEY] = body;
};
export const attachedBody = (mesh: THREE.Object3D) =>
  mesh.userData[BODY_KEY] as AnimalBody;
