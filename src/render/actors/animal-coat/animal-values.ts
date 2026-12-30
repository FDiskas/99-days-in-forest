import * as THREE from "three";
import type { Node } from "three/webgpu";
import { uniform } from "three/tsl";
import { attachedBody, type CoatUniforms } from "./wardrobe";
type Frame = { object?: THREE.Object3D | null };
/** Reads a value of the animal that is being drawn, so that all animals share one shader. */
const ofAnimal = <T>(initial: T, read: (uniforms: CoatUniforms) => T) =>
  (
    uniform(initial as never) as unknown as {
      onObjectUpdate(callback: (frame: Frame) => T): unknown;
    }
  ).onObjectUpdate(({ object }) => read(attachedBody(object!).uniforms));
const number = (read: (uniforms: CoatUniforms) => number) =>
  ofAnimal(0, read) as Node<"float">;
const vector = (read: (uniforms: CoatUniforms) => THREE.Vector3) =>
  ofAnimal(new THREE.Vector3(), read) as Node<"vec3">;
export const layerCount = /*@__PURE__*/ number((u) => u.uShells.value);
export const hasLayers = /*@__PURE__*/ number((u) => u.uShellsOn.value);
export const hairForce = /*@__PURE__*/ vector((u) => u.uFurForce.value);
export const hackles = /*@__PURE__*/ number((u) => u.uFurRaise.value);
export const animalTime = /*@__PURE__*/ number((u) => u.uTime.value);
export const paintsEyes = /*@__PURE__*/ number((u) => u.uPaintEyes.value);
export const bareTone = /*@__PURE__*/ vector((u) => u.uBaseTone.value);
/** The game shows animals larger than life. Hair lengths stay in real metres. */
export const animalSize = /*@__PURE__*/ (
  uniform(1) as unknown as {
    onObjectUpdate(callback: (frame: Frame) => number): unknown;
  }
).onObjectUpdate(({ object }) =>
  object!.matrixWorld.getMaxScaleOnAxis(),
) as Node<"float">;
