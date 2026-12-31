import { describe, expect, test } from "bun:test";
import type { TreeKind } from "../../src/domain/types";
import {
  TreeModel,
  type TreeDetail,
  type TreeGeometry,
} from "../../src/render/tree-geometry";
import { SPECIES } from "../../src/render/tree-species";

const KINDS: TreeKind[] = ["pine", "spruce", "birch"];
const SEED = 7;
const MOST_TRIANGLES: Record<TreeDetail, number> = {
  near: 5000,
  young: 2600,
  far: 900,
  sparse: 220,
};
const parts = ({ trunk, foliage }: TreeGeometry) => [trunk, foliage];
const positions = (shape: TreeGeometry) =>
  parts(shape).flatMap((part) => [...part.getAttribute("position").array]);
function trunkTop({ trunk }: TreeGeometry) {
  trunk.computeBoundingBox();
  return trunk.boundingBox!.max.y;
}
for (const kind of KINDS)
  describe(kind, () => {
    const model = new TreeModel(kind, SEED);
    const adult = model.geometry("near");
    test("the same seed grows the same tree, another seed another one", () => {
      const again = new TreeModel(kind, SEED).geometry("near");
      const other = new TreeModel(kind, SEED + 1).geometry("near");
      expect(positions(again)).toEqual(positions(adult));
      expect(positions(other)).not.toEqual(positions(adult));
    });
    test("has the height of its species", () => {
      const { height } = SPECIES[kind];
      expect(Math.abs(trunkTop(adult) - height)).toBeLessThan(0.3);
    });
    test("a young tree is a small copy of the grown one", () => {
      const ratio = trunkTop(model.geometry("near", 0.25)) / trunkTop(adult);
      expect(ratio).toBeCloseTo(0.25, 1);
    });
    test("has no broken points at any age", () => {
      for (const age of [0.07, 0.36, 1])
        expect(
          positions(model.geometry("near", age)).every(Number.isFinite),
        ).toBe(true);
    });
    test("keeps its height without branches", () => {
      expect(trunkTop(model.geometry("sparse"))).toBeCloseTo(
        trunkTop(adult),
        1,
      );
    });
    test("stays inside the triangle budget", () => {
      for (const detail of ["near", "young", "far", "sparse"] as const) {
        const triangles = parts(model.geometry(detail)).reduce(
          (sum, part) => sum + part.index!.count / 3,
          0,
        );
        expect(triangles).toBeLessThan(MOST_TRIANGLES[detail]);
      }
    });
  });
