/** How the player wants to walk, seen from the player. Both numbers are from -1 to 1. */
export type Steering = {
  right: number;
  forward: number;
  wantsSprint: boolean;
};
export const STANDING: Steering = { right: 0, forward: 0, wantsSprint: false };
/** Pixels from the middle of the ring to its edge. */
export const STICK_RADIUS = 52;
/** Pixels that a thumb trembles without a wish to walk. */
const DEAD_ZONE = 7;
/** Sprinting costs stamina, so the thumb must clearly leave the ring. */
const SPRINT_TRAVEL = STICK_RADIUS * 1.3;
/** Turns the travel of the thumb in pixels into a walk. Down the screen is backwards. */
export function steeringFrom(across: number, down: number): Steering {
  const travel = Math.hypot(across, down);
  if (travel <= DEAD_ZONE) return STANDING;
  const strength = Math.min(
    1,
    (travel - DEAD_ZONE) / (STICK_RADIUS - DEAD_ZONE),
  );
  return {
    right: (across / travel) * strength,
    forward: (-down / travel) * strength,
    wantsSprint: travel >= SPRINT_TRAVEL,
  };
}
