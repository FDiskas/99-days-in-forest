import * as THREE from "three";
import {
  float,
  mix,
  normalMap,
  texture as textureNode,
  uv,
  vec2,
} from "three/tsl";
import { heightAt, rng, polar } from "../domain/math";
import { WORLD_RADIUS } from "../domain/constants";
import { isInClearing } from "../domain/landmarks";
import type { Simulation } from "../domain/simulation";
import type { Landmark } from "../domain/types";
import { pbr, texture } from "./assets";
import { DRAW_ORDER } from "./layers";
import { forestMaterial } from "./materials";
import { EVERYWHERE, Scatter, type Spot } from "./scatter";
import { terrainData } from "./terrain-data";
const ROCK_COUNT = 700;
const dummy = new THREE.Object3D();
export function rockGeometry(size: number, detail = 2) {
  const g = new THREE.IcosahedronGeometry(size, detail);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      s =
        1 +
        0.14 *
          Math.sin((x / size) * 5.2 + (y / size) * 3.1) *
          Math.cos((z / size) * 4.4) +
        0.09 * Math.sin((z / size) * 8 + (x / size) * 3);
    p.setXYZ(i, x * s, y * s, z * s);
  }
  g.computeVertexNormals();
  return g;
}
/** Blends bare earth and moss in wide patches. The camp itself stays bare. */
function groundMaterial() {
  const material = forestMaterial({ vertexColors: true, roughness: 0.95 });
  const position = uv().mul(2.2);
  const { x, y } = position;
  const patches = x
    .mul(0.39)
    .sin()
    .mul(y.mul(0.31).cos())
    .add(x.mul(0.62).add(y.mul(0.49)).sin().mul(0.5))
    .add(0.45);
  const blend = position
    .length()
    .smoothstep(float(5.5), float(12))
    .mul(patches.smoothstep(float(-0.45), float(0.65)))
    .toVar();
  const mossUv = uv().mul(0.85);
  const layered = (suffix: "diff" | "normal" | "rough") =>
    mix(
      textureNode(texture("ground-" + suffix)),
      textureNode(texture("moss-" + suffix), mossUv),
      blend,
    );
  material.colorNode = layered("diff");
  material.roughnessNode = layered("rough").g.mul(0.95);
  material.normalNode = normalMap(layered("normal"), vec2(0.85));
  return material;
}
/** Rocks may lie at the edge of a landmark, but not inside of it. */
const ROCK_MARGIN = -1.5;
function createRocks(
  scene: THREE.Scene,
  { seed, landmarks }: { seed: number; landmarks: Landmark[] },
) {
  const random = rng(seed + 357);
  const geometry = rockGeometry(1, 2);
  geometry.computeBoundingSphere();
  const spots = Array.from({ length: ROCK_COUNT }, (): Spot | null => {
    const p = polar(
      16 + Math.sqrt(random()) * (WORLD_RADIUS - 20),
      random() * Math.PI * 2,
    );
    const scale = 0.2 + random() * 1.25;
    dummy.position.set(p.x, heightAt(p.x, p.z, seed) + scale * 0.2, p.z);
    dummy.scale.set(scale, scale * 0.65, scale * 0.85);
    dummy.rotation.set(random(), random() * 6, random());
    dummy.updateMatrix();
    const matrix = dummy.matrix.clone();
    const bounds = geometry.boundingSphere!.clone().applyMatrix4(matrix);
    return isInClearing(landmarks, p, ROCK_MARGIN) ? null : { matrix, bounds };
  }).filter((spot) => spot !== null);
  const material = forestMaterial({
    ...pbr("stone"),
    color: "#a7aaa0",
    roughness: 0.95,
  });
  const parts = [{ geometry, material }];
  return new Scatter(scene, spots, {
    levels: [{ parts, renderOrder: DRAW_ORDER.rocks, range: EVERYWHERE }],
    sunCasters: parts,
    flameCasters: parts,
  });
}
/** Builds the ground. Its rocks are culled one by one, like the trees. */
export function createTerrain(scene: THREE.Scene, sim: Simulation) {
  const seed = sim.state.seed,
    data = terrainData(seed);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(data.positions, 3),
  );
  geometry.setAttribute("uv", new THREE.BufferAttribute(data.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  const colors = new Float32Array(data.positions.length);
  const grass = new THREE.Color("#c1c6a8"),
    dirt = new THREE.Color("#d0c3ab"),
    moss = new THREE.Color("#86966e");
  for (let i = 0; i < data.positions.length; i += 3) {
    const x = data.positions[i]!,
      z = data.positions[i + 2]!,
      r = Math.hypot(x, z);
    const blend = 0.5 + 0.3 * Math.sin(x * 0.08) * Math.cos(z * 0.095);
    const color =
      r < 10
        ? dirt.clone().lerp(grass, r / 13)
        : grass.clone().lerp(moss, blend);
    color.toArray(colors, i);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const material = groundMaterial();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = DRAW_ORDER.ground;
  scene.add(mesh);
  const border = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 129 }, (_, i) => {
        const a = (i / 128) * Math.PI * 2,
          p = polar(WORLD_RADIUS, a);
        return new THREE.Vector3(p.x, heightAt(p.x, p.z, seed) + 0.05, p.z);
      }),
    ),
    new THREE.LineBasicMaterial({
      color: "#b09560",
      transparent: true,
      opacity: 0.5,
    }),
  );
  scene.add(border);
  // Moss and dark ground under trunks approximate local ambient occlusion.
  const spots = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: "#1a2216",
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
    sim.world.trees.length,
  );
  sim.world.trees.forEach((tree, i) => {
    const p = tree.position;
    dummy.position.set(p.x, heightAt(p.x, p.z, seed) + 0.025, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(tree.scale * 2.4, 1, tree.scale * 2.4);
    dummy.updateMatrix();
    spots.setMatrixAt(i, dummy.matrix);
  });
  scene.add(spots);
  const { landmarks } = sim.world;
  return { rocks: createRocks(scene, { seed, landmarks }) };
}
