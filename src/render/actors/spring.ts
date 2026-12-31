type Look = {
  /** Radians per second of the free movement. */
  pace: number;
  /** 1 comes to rest without a swing, smaller values swing for longer. */
  damping: number;
};
const LONGEST_STEP = 1 / 60;
/** A value that follows its goal with weight, so it arrives late and swings past. */
export class Spring {
  value = 0;
  velocity = 0;
  constructor(private readonly look: Look) {}
  push(velocity: number) {
    this.velocity += velocity;
  }
  update(goal: number, dt: number) {
    const { pace, damping } = this.look;
    // Short steps keep the spring stable in slow frames.
    for (let left = dt; left > 0; left -= LONGEST_STEP) {
      const step = Math.min(left, LONGEST_STEP);
      const pull = pace * pace * (goal - this.value);
      this.velocity += (pull - 2 * damping * pace * this.velocity) * step;
      this.value += this.velocity * step;
    }
    return this.value;
  }
}
