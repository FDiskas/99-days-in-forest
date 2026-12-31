import { MathUtils } from "three";
import type { AdventurerRig } from "./adventurer-rig";
import { Spring } from "./spring";
export type BraidFrame = {
  /** Metres per second to the front and upwards. */
  forward: number;
  rise: number;
  /** Radians per second to the left. */
  turning: number;
  /** Pitch of the back and of the head in the world. Positive leans to the front. */
  back: number;
  head: number;
};
const { clamp } = MathUtils;
const SWING = { pace: 9, damping: 0.3 } as const;
/** Radians for each metre per second. */
const WIND = 0.045;
const FALL_LIFT = 0.13;
const TURN_SWING = 0.07;
const HIGHEST_SWING = 1.5;
/** The braid lies on the back and cannot swing into it. */
const LOWEST_SWING = -0.04;
const END_FOLLOWS = 0.55;
/** Lets the braid hang down, lie on a bent back and swing with every movement. */
export class BraidMotion {
  private readonly away = new Spring(SWING);
  private readonly aside = new Spring(SWING);
  private readonly end = new Spring({ pace: 7, damping: 0.25 });
  constructor(private readonly joints: AdventurerRig["joints"]) {}
  update(frame: BraidFrame, dt: number) {
    const { braid, braidEnd } = this.joints;
    const wind = Math.max(0, frame.forward) * WIND;
    const lift = Math.max(0, -frame.rise) * FALL_LIFT;
    this.away.update(wind + lift, dt);
    if (this.away.value < LOWEST_SWING) {
      this.away.value = LOWEST_SWING;
      this.away.velocity = Math.abs(this.away.velocity) * 0.4;
    }
    const swing = Math.min(this.away.value, HIGHEST_SWING);
    this.aside.update(clamp(frame.turning * TURN_SWING, -0.7, 0.7), dt);
    this.end.update(swing, dt);
    const slope = Math.max(0, frame.back);
    braid.rotation.x = slope + swing - frame.head;
    braid.rotation.z = this.aside.value;
    braidEnd.rotation.x = clamp(
      (this.end.value - swing) * END_FOLLOWS,
      -0.4,
      0.5,
    );
    braidEnd.rotation.z = this.aside.value * END_FOLLOWS;
  }
}
