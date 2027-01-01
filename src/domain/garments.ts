import type { GarmentKind, Player, RecipeKind } from "./types";

type Garment = {
  /** The field of the player that remembers the garment. */
  flag: "hasCoat" | "hasArmor" | "hasPouch" | "hasBoots";
  /** The answer to a second one. */
  owned: string;
  effect: string;
};

/** Things from pelts that a player wears until the end of the game. */
export const GARMENTS: Record<GarmentKind, Garment> = {
  coat: {
    flag: "hasCoat",
    owned: "Šiltą kailį jau vilki.",
    effect: "Šaltis tave veiks perpus silpniau.",
  },
  armor: {
    flag: "hasArmor",
    owned: "Kailio šarvus jau vilki.",
    effect: "Kandžiai ir smūgiai žeis ketvirtadaliu silpniau.",
  },
  pouch: {
    flag: "hasPouch",
    owned: "Kailinį krepšį jau turi.",
    effect: "Maiše daugiau vietos.",
  },
  boots: {
    flag: "hasBoots",
    owned: "Kailinius batus jau avi.",
    effect: "Priešai tave pastebės iš arčiau.",
  },
};
export const GARMENT_KINDS = Object.keys(GARMENTS) as GarmentKind[];
export const isGarmentKind = (kind: RecipeKind): kind is GarmentKind =>
  kind in GARMENTS;
export const wears = (player: Player, kind: GarmentKind) =>
  player[GARMENTS[kind].flag];
