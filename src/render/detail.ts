import type { GraphicsDevice } from "./renderer";
/** What the player chooses. "auto" watches the frame rate. */
export type Quality = "auto" | "low" | "high";
export type Fineness = "coarse" | "fine";
/** How much work the picture may cost. A change of it rebuilds the shaders once. */
export type Detail = {
  trees: Fineness;
  undergrowth: Fineness;
  fire: Fineness;
  hasGlow: boolean;
  hasSmoothEdges: boolean;
  hasSunShadows: boolean;
  /** The campfire and this many of the nearest torches throw shadows. */
  shadowTorches: number;
  /** Torches further away give light without shadows. */
  plainTorches: number;
  /** Metres from which the light of flames is still seen through the fog of the night. */
  flameSight: number;
};
export type DetailName = "finest" | "fine" | "coarse" | "software";
const FINE: Detail = {
  trees: "fine",
  undergrowth: "fine",
  fire: "fine",
  hasGlow: true,
  hasSmoothEdges: true,
  hasSunShadows: true,
  shadowTorches: 0,
  plainTorches: 4,
  flameSight: 120,
};
export const DETAILS: Record<DetailName, Detail> = {
  finest: { ...FINE, shadowTorches: 4, plainTorches: 6 },
  fine: FINE,
  coarse: {
    trees: "coarse",
    undergrowth: "coarse",
    fire: "coarse",
    hasGlow: false,
    hasSmoothEdges: false,
    hasSunShadows: false,
    shadowTorches: 0,
    plainTorches: 2,
    flameSight: 0,
  },
  /** The processor draws. Many pixels cost it more than many triangles. */
  software: {
    ...FINE,
    undergrowth: "coarse",
    fire: "coarse",
    hasGlow: false,
    hasSmoothEdges: false,
    flameSight: 0,
  },
};
const CHEAPER: Partial<Record<DetailName, DetailName>> = {
  finest: "fine",
  fine: "coarse",
};
export const cheaperThan = (name: DetailName) => CHEAPER[name];
/** Shadows of flames need more textures in one shader than old browsers allow. */
const bestDetail = ({
  isSoftware,
  canSimulate,
}: GraphicsDevice): DetailName => {
  if (isSoftware) return "software";
  return canSimulate ? "finest" : "fine";
};
/** Phones start without the shadows of flames, which cost them the most. */
const firstDetail = (device: GraphicsDevice): DetailName => {
  const best = bestDetail(device);
  return best === "finest" && device.isHandheld ? "fine" : best;
};
export const detailFor = (
  quality: Quality,
  device: GraphicsDevice,
): DetailName => {
  switch (quality) {
    case "low":
      return "coarse";
    case "high":
      return bestDetail(device);
    case "auto":
      return firstDetail(device);
  }
};
