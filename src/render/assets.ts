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
  "pine-diff",
  "pine-alpha",
  "fir-diff",
  "fir-alpha",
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
      cropFoliage(
        "pine",
        [20, 35, 205, 420],
        [
          [0.06, 0],
          [0.88, 0],
          [1, 0.12],
          [0.95, 0.64],
          [0.83, 0.9],
          [0.75, 1],
          [0.3, 1],
          [0.11, 0.88],
          [0, 0.32],
          [0.02, 0.08],
        ],
      );
      cropFoliage("fir", [657, 27, 316, 362]);
      cropFoliage("fern", [75, 100, 177, 877]);
      cropFoliage("grass", [208, 770, 283, 135]);
    })
    .catch((error) => {
      ready = undefined;
      throw error;
    }));
}
function cropFoliage(
  prefix: string,
  rect: [number, number, number, number],
  polygon?: number[][],
) {
  for (const suffix of ["diff", "alpha"]) {
    const key = prefix + "-" + suffix,
      original = assets.get(key)!;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (polygon) {
      ctx.beginPath();
      polygon.forEach(([x, y], i) =>
        i
          ? ctx.lineTo(x! * canvas.width, y! * canvas.height)
          : ctx.moveTo(x! * canvas.width, y! * canvas.height),
      );
      ctx.closePath();
      ctx.clip();
    }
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
function keepCrownNormals(material: MeshStandardNodeMaterial) {
  material.normalNode = normalViewGeometry;
  return material;
}
export function foliageMaterial(prefix: "pine" | "fir" | "fern" | "grass") {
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
export function broadleafMaterial() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.strokeStyle = "#6a6742";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 500);
  ctx.quadraticCurveTo(100, 250, 138, 20);
  ctx.stroke();
  for (let i = 0; i < 124; i++) {
    const t = i / 124,
      y = 470 - t * 420 + Math.sin(i * 2.39) * 26,
      side = i % 2 ? 1 : -1,
      width = (0.4 + Math.sin(t * Math.PI) * 0.6) * 75;
    const x = 128 + side * width * 0.58,
      size = 8.5 + Math.sin(i * 3.1) * 3;
    ctx.strokeStyle = "#706643";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(128, y + 12);
    ctx.lineTo(x + side * width * 0.6, y - 22);
    ctx.stroke();
    ctx.save();
    ctx.translate(x + side * width * 0.45, y - 12);
    ctx.rotate(side * 0.76);
    ctx.fillStyle = ["#587440", "#667e43", "#4a6638", "#82934d"][i % 4]!;
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.58, size, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#96a45b";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(0, size);
    ctx.stroke();
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return keepCrownNormals(
    forestMaterial({
      map,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.92,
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
