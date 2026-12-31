/** The camera of the player does not see this layer, but the sun and the moon do. */
export const SHADOW_ONLY_LAYER = 1;
/**
 * What usually stands in front is drawn first and hides the rest, which then costs
 * nothing. Animals, people and things keep the default 0.
 */
export const DRAW_ORDER = {
  nearTrees: 1,
  undergrowth: 2,
  rocks: 3,
  farTrees: 4,
  ground: 5,
  sky: 6,
} as const;
