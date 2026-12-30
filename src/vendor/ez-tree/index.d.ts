import type { BufferGeometry, Group } from "three";

/** Values for the trunk (0), branches (1), twigs (2) and leaf stems (3). */
type PerLevel = Record<0 | 1 | 2 | 3, number>;
type PerChildLevel = Record<1 | 2 | 3, number>;

export type TreeOptions = {
  seed: number;
  type: "deciduous" | "evergreen";
  bark: { textureScale: { x: number; y: number } };
  branch: {
    levels: number;
    angle: PerChildLevel;
    children: Record<0 | 1 | 2, number>;
    force: {
      direction: { x: number; y: number; z: number };
      strength: number;
    };
    gnarliness: PerLevel;
    length: PerLevel;
    radius: PerLevel;
    sections: PerLevel;
    segments: PerLevel;
    start: PerChildLevel;
    taper: PerLevel;
    twist: PerLevel;
  };
  leaves: {
    billboard: "single" | "double";
    angle: number;
    count: number;
    start: number;
    size: number;
    sizeVariance: number;
    tint: number;
    alphaTest: number;
  };
};

export type DetailLevel = {
  sectionStride?: number;
  segmentFactor?: number;
  leafStride?: number;
  leafScale?: number;
  billboard?: "single" | "double";
};

export class Tree extends Group {
  options: TreeOptions & { copy(source: object): void };
  createGeometry(detail?: DetailLevel): {
    branches: BufferGeometry;
    leaves: BufferGeometry;
  };
}

export const TreePreset: Record<"Pine Medium" | "Aspen Medium", TreeOptions>;
