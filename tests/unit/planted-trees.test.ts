import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { PLANT_GROWTH_SECONDS } from "../../src/domain/constants";
import { createState, growthOf, treeFrom } from "../../src/domain/rules";
import { Simulation } from "../../src/domain/simulation";
import type { Plant } from "../../src/domain/types";
import { ageOf, PlantedTrees } from "../../src/render/planted-trees";
import type { TreeMaterials } from "../../src/render/tree-materials";

const VIEW_DISTANCE = 220;
const seedling: Plant = { id: "P1", position: { x: 55, z: 0 }, plantedAt: 0 };
const look = {
  bark: new THREE.MeshBasicMaterial(),
  leaves: new THREE.MeshBasicMaterial(),
};
const materials: TreeMaterials = { pine: look, spruce: look, birch: look };

function garden(plants: Plant[]) {
  const state = createState(5);
  state.player.position = { x: 55, z: 4 };
  state.plants = plants;
  const sim = new Simulation(5, state);
  const scene = new THREE.Scene();
  const view = new PlantedTrees(scene, sim, materials);
  /** Trees that are drawn: each has one trunk and one crown. */
  const drawnTrees = () => {
    view.sync(VIEW_DISTANCE);
    const meshes = scene.children as THREE.InstancedMesh[];
    const parts = meshes.filter((mesh) => mesh.visible);
    return parts.reduce((sum, mesh) => sum + mesh.count, 0) / 2;
  };
  return { sim, drawnTrees };
}

describe("a planted seed", () => {
  test("growth runs from 0 to 1 in three days and stays there", () => {
    expect(growthOf(seedling, 0)).toBe(0);
    expect(growthOf(seedling, PLANT_GROWTH_SECONDS / 2)).toBe(0.5);
    expect(growthOf(seedling, PLANT_GROWTH_SECONDS)).toBe(1);
    expect(growthOf(seedling, PLANT_GROWTH_SECONDS * 2)).toBe(1);
  });
  test("is larger at every later moment until it is full grown", () => {
    const ages = Array.from({ length: 21 }, (_, i) =>
      ageOf(seedling, (i / 20) * PLANT_GROWTH_SECONDS),
    );
    for (let i = 1; i < ages.length; i++)
      expect(ages[i]).toBeGreaterThan(ages[i - 1]!);
    expect(ages.at(-1)).toBe(1);
  });
  test("is drawn once at every moment of its life", () => {
    const { sim, drawnTrees } = garden([seedling]);
    for (let part = 0; part <= 1.5; part += 0.05) {
      sim.state.elapsed = part * PLANT_GROWTH_SECONDS;
      expect(drawnTrees()).toBe(1);
    }
  });
  test("disappears only when the grown tree is felled", () => {
    const { sim, drawnTrees } = garden([seedling]);
    sim.state.elapsed = PLANT_GROWTH_SECONDS;
    sim.step(0);
    const tree = sim.world.trees.find(({ id }) => id === seedling.id)!;
    sim.chop(tree, tree.hp - 1);
    expect(drawnTrees()).toBe(1);
    sim.chop(tree, 1);
    expect(drawnTrees()).toBe(0);
  });
  test("is not lost in a large plantation", () => {
    const plants = Array.from({ length: 100 }, (_, i) => ({
      ...seedling,
      id: "P" + (i + 1),
      position: { x: 40 + (i % 10) * 3, z: Math.floor(i / 10) * 3 },
    }));
    expect(garden(plants).drawnTrees()).toBe(100);
  });
  test("becomes a random kind of tree with a random size", () => {
    const trees = Array.from({ length: 300 }, (_, i) =>
      treeFrom({ ...seedling, id: "P" + i }, 5),
    );
    for (const kind of ["pine", "spruce", "birch"])
      expect(trees.filter((tree) => tree.kind === kind).length).toBeGreaterThan(
        60,
      );
    expect(new Set(trees.map(({ scale }) => scale)).size).toBeGreaterThan(200);
    expect(new Set(trees.map(({ hp }) => hp)).size).toBe(1);
  });
  test("becomes the same tree on every computer and after every load", () => {
    expect(treeFrom({ ...seedling }, 5)).toEqual(treeFrom(seedling, 5));
  });
});
