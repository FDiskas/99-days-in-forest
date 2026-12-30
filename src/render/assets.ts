import * as THREE from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import { normalViewGeometry } from "three/tsl";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { forestMaterial } from "./materials";
const loader = new THREE.TextureLoader();
const assets = new Map<string, THREE.Texture>();
let axeModel: THREE.Group | undefined;
let ready: Promise<void> | undefined;
const names = [
  "ground-diff",
  "ground-normal",
  "ground-rough",
  "bark-diff",
  "bark-normal",
  "bark-rough",
  "fern-diff",
  "fern-alpha",
  "grass-diff",
  "grass-alpha",
  "stone-diff",
  "stone-normal",
  "stone-rough",
  "moss-diff",
  "moss-normal",
  "moss-rough",
];
/** Leaf pictures with transparency. */
const LEAVES = ["pine-leaves", "aspen-leaves"];
export function loadAssets() {
  return (ready ??= Promise.all([
    ...names.map(async (name) => {
      const t = await loader.loadAsync(
        import.meta.env.BASE_URL + "assets/" + name + ".jpg",
      );
      t.colorSpace = name.endsWith("-diff")
        ? THREE.SRGBColorSpace
        : THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      assets.set(name, t);
    }),
    ...LEAVES.map(async (name) => {
      const t = await loader.loadAsync(
        import.meta.env.BASE_URL + "assets/" + name + ".png",
      );
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      assets.set(name, t);
    }),
    new GLTFLoader()
      .loadAsync(import.meta.env.BASE_URL + "assets/axe/wooden_axe_02_1k.gltf")
      .then((gltf) => {
        axeModel = gltf.scene;
        axeModel.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const source = o.material as THREE.MeshStandardMaterial;
          o.material = forestMaterial({
            map: source.map,
            normalMap: source.normalMap,
            normalScale: source.normalScale,
            roughnessMap: source.roughnessMap,
            roughness: source.roughness,
            metalnessMap: source.metalnessMap,
            metalness: source.metalness,
          });
          o.castShadow = true;
          o.receiveShadow = true;
        });
      }),
  ])
    .then(() => {
      cropFoliage("fern", [75, 100, 177, 877]);
      cropFoliage("grass", [208, 770, 283, 135]);
    })
    .catch((error) => {
      ready = undefined;
      throw error;
    }));
}
function cropFoliage(prefix: string, rect: [number, number, number, number]) {
  for (const suffix of ["diff", "alpha"]) {
    const key = prefix + "-" + suffix,
      original = assets.get(key)!;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      original.image as CanvasImageSource,
      ...rect,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = original.colorSpace;
    t.anisotropy = 4;
    assets.set(key, t);
    original.dispose();
  }
}
export function texture(name: string) {
  return assets.get(name)!;
}
export function pbr(prefix: "ground" | "bark" | "stone" | "moss") {
  return {
    map: texture(prefix + "-diff"),
    normalMap: texture(prefix + "-normal"),
    roughnessMap: texture(prefix + "-rough"),
  };
}
/**
 * Leaf cards carry normals of the whole crown. Without this change three.js
 * flips them on back faces, which paints half of every tree black.
 */
export function keepCrownNormals(material: MeshStandardNodeMaterial) {
  material.normalNode = normalViewGeometry;
  return material;
}
export function foliageMaterial(prefix: "fern" | "grass") {
  return keepCrownNormals(
    forestMaterial({
      map: texture(prefix + "-diff"),
      alphaMap: texture(prefix + "-alpha"),
      alphaTest: 0.43,
      side: THREE.DoubleSide,
      roughness: 0.9,
      emissive: "#53694a",
      emissiveIntensity: 0.05,
    }),
  );
}
export function axeAsset() {
  const group = new THREE.Group();
  if (axeModel) {
    const model = axeModel.clone(true);
    model.rotation.y = Math.PI;
    model.position.y = 0.19;
    group.add(model);
  }
  return group;
}
