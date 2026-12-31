/** The camera of the player does not see this layer, but every light does. */
export const SHADOW_ONLY_LAYER = 1;
/** Only the sun and the moon see the trees and rocks that are chosen for their light. */
export const SUN_SHADOW_LAYER = 2;
/** Only flames see the trees and rocks around them. */
export const FLAME_SHADOW_LAYER = 3;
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
