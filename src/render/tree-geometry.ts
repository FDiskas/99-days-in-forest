import * as THREE from "three";
import type { TreeKind } from "../domain/types";
import { Tree, type DetailLevel, type TreeOptions } from "../vendor/ez-tree";
import { SPECIES } from "./tree-species";

export type TreeGeometry = {
  trunk: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
};
export type TreeDetail = "near" | "young" | "far" | "sparse";
const DETAIL: Record<TreeDetail, DetailLevel> = {
  near: {},
  young: { sectionStride: 2, leafStride: 2, leafScale: 1.3 },
  far: {
    sectionStride: 4,
    segmentFactor: 0.4,
    leafStride: 4,
    leafScale: 1.9,
    billboard: "single",
  },
  /** A bare trunk with few large leaf cards. */
  sparse: {
    sectionStride: 6,
    segmentFactor: 0.4,
    leafStride: 9,
    leafScale: 2.7,
    billboard: "single",
  },
};
/** Metres of trunk below the ground, so that no gap opens on a slope. */
const TRUNK_SINK = 0.12;

/** Points every leaf normal out of the crown, so light wraps around the tree. */
function shadeAsCrown(foliage: THREE.BufferGeometry, scale: number) {
  const position = foliage.getAttribute("position"),
    normal = foliage.getAttribute("normal");
  const outward = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    outward.fromBufferAttribute(position, i).setY(0).divideScalar(scale);
    outward.y = 0.35 + outward.length() * 0.45;
    normal.setXYZ(i, ...outward.normalize().toArray());
  }
}
/**
 * The age control of the tree generator block: 1 is full grown. A thin branch
 * bends more in ez-tree, so its bending is reduced. The seed then gives the
 * same shape at every age.
 */
function atAge(adult: TreeOptions, age: number): TreeOptions {
  const options = structuredClone(adult);
  const { branch, leaves } = options;
  const thickness = age ** 1.3;
  for (const level of [0, 1, 2, 3] as const) {
    branch.length[level] *= age;
    branch.gnarliness[level] *= Math.sqrt(thickness);
  }
  // Every other radius is a fraction of the trunk.
  branch.radius[0] *= thickness;
  branch.force.strength *= thickness;
  leaves.size *= Math.sqrt(age);
  return options;
}
function grow(options: TreeOptions, detail: TreeDetail): TreeGeometry {
  const tree = new Tree();
  tree.options.copy(options);
  const { branches, leaves } = tree.createGeometry(DETAIL[detail]);
  if (detail === "sparse") cutBranches(branches, options);
  return { trunk: branches, foliage: leaves };
}
/** Keeps only the trunk, which the generator always puts first. */
function cutBranches(
  branches: THREE.BufferGeometry,
  { branch: { sections, segments } }: TreeOptions,
) {
  const { sectionStride = 1, segmentFactor = 1 } = DETAIL.sparse;
  const rings = Math.ceil(sections[0] / sectionStride);
  const sides = Math.max(3, Math.round(segments[0] * segmentFactor));
  const corners = branches.index!.array.slice(0, rings * sides * 6);
  branches.setIndex(new THREE.BufferAttribute(corners, 1));
}
function heightOf({ trunk }: TreeGeometry) {
  trunk.computeBoundingBox();
  return trunk.boundingBox!.max.y;
}
/** Grows one individual of a species. The same seed always gives the same tree. */
export class TreeModel {
  private readonly adult: TreeOptions;
  private readonly metres: number;
  constructor(kind: TreeKind, seed: number) {
    const { height, options } = SPECIES[kind];
    this.adult = { ...options, seed };
    const measured = grow(this.adult, "far");
    this.metres = height / heightOf(measured);
    measured.trunk.dispose();
    measured.foliage.dispose();
  }
  geometry(detail: TreeDetail, age = 1): TreeGeometry {
    const result = grow(atAge(this.adult, age), detail);
    shadeAsCrown(result.foliage, age / this.metres);
    for (const geometry of [result.trunk, result.foliage]) {
      geometry.scale(this.metres, this.metres, this.metres);
      geometry.translate(0, -TRUNK_SINK * age, 0);
    }
    return result;
  }
}
