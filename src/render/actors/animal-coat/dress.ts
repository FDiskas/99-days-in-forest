import type * as THREE from "three";
import type { Animal } from "procedural-animals";
import { FurMaterial, SkinMaterial } from "./coat-material";
import { styleOf } from "./coat-style";
import { createEyeMaterial } from "./eye-material";
import { furGeometry, skinGeometry } from "./geometry";
import { attachBody, bodyOf, type AnimalBody } from "./wardrobe";
type Outfit = {
  skin: THREE.Material;
  fur: THREE.Material;
  eye: THREE.Material;
};
/** Animals of one look share their shaders, so a new one appears without a stutter. */
const outfits = new Map<string, Outfit>();
function outfitOf(look: string, { uniforms, eyes, eyeUniforms }: AnimalBody) {
  let outfit = outfits.get(look);
  if (!outfit) {
    const style = styleOf(uniforms);
    outfit = {
      skin: new SkinMaterial(style),
      fur: new FurMaterial(style),
      eye: createEyeMaterial({
        eyes: eyeUniforms,
        cornea: eyes[0]!.material.clearcoat,
      }),
    };
    outfits.set(look, outfit);
  }
  return outfit;
}
/** Replaces the WebGL shaders of the library with node materials of the game. */
export class AnimalCoat {
  private readonly body: AnimalBody;
  private readonly libraryEyes: THREE.MeshPhysicalMaterial[];
  constructor(animal: Animal, look: string) {
    this.body = bodyOf(animal);
    const { base, shells, eyes } = this.body;
    const outfit = outfitOf(look, this.body);
    this.libraryEyes = eyes.map((eye) => eye.material);
    for (const mesh of [base, shells, ...eyes]) attachBody(mesh, this.body);
    base.geometry = skinGeometry(this.body);
    base.material = outfit.skin;
    shells.material = outfit.fur;
    for (const eye of eyes) (eye as THREE.Mesh).material = outfit.eye;
    this.refresh();
  }
  /** Call this after the library changed the quality, and with it the number of layers. */
  refresh() {
    const { shells, fins } = this.body;
    if (shells.visible) shells.geometry = furGeometry(this.body);
    fins.visible = false;
  }
  /** The library frees the materials of its own eyes, so it must get them back first. */
  release() {
    this.body.eyes.forEach((eye, i) => {
      eye.material = this.libraryEyes[i]!;
    });
  }
}
