import type { Object3D } from "three";
import type { Place } from "../../domain/structures";
import type { Crate } from "../../domain/types";
import type { LocalGround } from "./models";
/** The slope of the ground is measured this far from the middle of a crate. */
const SLOPE_REACH = 0.3;
/** Neighbours look in different directions, but every crate keeps its own. */
const yawOf = ({ id }: Crate) => Number(id.slice(1)) * 0.87;
type Surface = {
  /** Puts an object on the ground and turns it. */
  locate: (object: Object3D, place: Place) => void;
  groundAround: (place: Place) => LocalGround;
};
/** Wooden crates with finished things that players have put on the ground. */
export class Crates {
  private readonly shown = new Map<string, Object3D>();
  constructor(
    private readonly scene: Object3D,
    /** Every crate is a copy of it with the same geometry. */
    private readonly model: Object3D,
    private readonly surface: Surface,
  ) {}
  sync(crates: Crate[]) {
    const ids = new Set(crates.map(({ id }) => id));
    for (const [id, object] of this.shown) {
      if (ids.has(id)) continue;
      object.removeFromParent();
      this.shown.delete(id);
    }
    for (const crate of crates) if (!this.shown.has(crate.id)) this.add(crate);
  }
  private add(crate: Crate) {
    const object = this.model.clone();
    const place = { position: crate.position, yaw: yawOf(crate) };
    this.layDown(object, place);
    this.scene.add(object);
    this.shown.set(crate.id, object);
  }
  /** Tilts the crate with the slope, so that no edge hangs in the air. */
  private layDown(object: Object3D, place: Place) {
    this.surface.locate(object, place);
    const ground = this.surface.groundAround(place);
    const slope = (rise: number) => Math.atan2(rise, SLOPE_REACH * 2);
    object.rotation.set(
      -slope(ground(0, SLOPE_REACH) - ground(0, -SLOPE_REACH)),
      place.yaw,
      slope(ground(SLOPE_REACH, 0) - ground(-SLOPE_REACH, 0)),
      "YXZ",
    );
  }
}
