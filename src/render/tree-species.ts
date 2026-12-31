import { TreePreset, type TreeOptions } from "../vendor/ez-tree";
import type { TreeKind } from "../domain/types";

type Controls = {
  [Group in "bark" | "branch" | "leaves"]?: {
    [Name in keyof TreeOptions[Group]]?: Partial<TreeOptions[Group][Name]>;
  };
};
type Species = {
  /** Metres from the ground to the top of a tree with scale 1. */
  height: number;
  options: TreeOptions;
};

/** Seeds of the individuals of each species. */
export const INDIVIDUALS: Record<TreeKind, number[]> = {
  pine: [310, 1204, 13977],
  spruce: [412, 2077, 11744],
  birch: [510, 18020, 36330],
};

/** Changes the controls of a preset and keeps the others. */
function adjust(preset: TreeOptions, controls: Controls): TreeOptions {
  const options = structuredClone(preset);
  for (const group of ["bark", "branch", "leaves"] as const)
    for (const [name, value] of Object.entries(controls[group] ?? {})) {
      const target = options[group] as Record<string, unknown>;
      target[name] =
        typeof value === "object"
          ? { ...(target[name] as object), ...value }
          : value;
    }
  return options;
}

/** Lengths and radii are in units of ez-tree. The height sets their real size. */
export const SPECIES: Record<TreeKind, Species> = {
  /** A Scots pine: a bare trunk under a high, open crown. */
  pine: {
    height: 13,
    options: adjust(TreePreset["Pine Medium"], {
      bark: { textureScale: { x: 2 } },
      branch: {
        angle: { 1: 78 },
        children: { 0: 46 },
        force: { strength: 0.004 },
        gnarliness: { 0: 0.05, 1: 0.12 },
        length: { 1: 25 },
        radius: { 0: 1.42, 1: 0.3 },
        sections: { 1: 4 },
        segments: { 1: 3 },
        start: { 1: 0.36 },
      },
      leaves: { angle: 42, count: 13, size: 4.2, start: 0.22, tint: 0xbfc0a4 },
    }),
  },
  /** A spruce: a narrow cone of hanging boughs that almost reach the ground. */
  spruce: {
    height: 11.5,
    options: adjust(TreePreset["Pine Medium"], {
      bark: { textureScale: { x: 2 } },
      branch: {
        angle: { 1: 108 },
        children: { 0: 62 },
        force: { strength: 0.002 },
        gnarliness: { 0: 0.02, 1: 0.05 },
        length: { 1: 20 },
        radius: { 0: 1.6, 1: 0.22 },
        sections: { 1: 3 },
        segments: { 1: 3 },
        start: { 1: 0.1 },
      },
      leaves: { angle: 34, count: 11, size: 4.4, start: 0.08, tint: 0x93ab9f },
    }),
  },
  /** A birch: a slim trunk and thin twigs with small loose leaves. */
  birch: {
    height: 11.5,
    options: adjust(TreePreset["Aspen Medium"], {
      bark: { textureScale: { x: 2 } },
      branch: {
        children: { 0: 11, 1: 3 },
        length: { 1: 9 },
        radius: { 0: 1.7, 1: 0.32 },
        sections: { 1: 5, 2: 3 },
        segments: { 1: 4, 2: 3 },
        start: { 1: 0.4 },
        taper: { 0: 0.6 },
      },
      leaves: { count: 12, size: 4.6, tint: 0x8fc070 },
    }),
  },
};
