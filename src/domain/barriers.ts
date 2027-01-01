import {
  DistanceField,
  FIELD_RADIUS,
  FIELD_REACH,
  BODY_RADIUS,
  COARSE,
  FINE,
  WAY_RADIUS,
} from "./distance-field";
import { angleTo, distance, towards } from "./math";
import {
  closestPoint,
  crosses,
  gapBetween,
  gapToPoint,
  type Segment,
} from "./segments";
import {
  GRINDER,
  isBlocking,
  isInside,
  isTableBuilt,
  ladderFoot,
  outlineOf,
  TABLE,
  towerBox,
  wallsOf,
} from "./structures";
import type { Obstacle, State, Structure, Vec2 } from "./types";
/** A straight way needs this much room on both sides of it to the next wall. */
const WALL_ROOM = 0.4;
/** More than there are enemies, so that each of them can keep the way to its own goal. */
const MAX_FIELDS = 96;
const ARRIVAL_DISTANCE = 2.5;
/** Enemies with a distant goal look for a way of this length first. */
const STAGE_LENGTH = 30;
/** Stages lie on a grid of this width, so that one field serves for many steps. */
const STAGE_GRID = 6;
/** A chosen point counts as reached from this distance. */
const STAGE_ARRIVAL = 0.6;
/** An enemy thinks again after this many ticks. */
const PATIENCE = 45;
/** A cell next to a round thing is open at this distance from its edge. */
const OPEN_MARGIN = 0.8;
/** The round things around an enemy: trunks, stones and the fire. */
export type Surroundings = {
  /** Everything that reaches into the circle with this middle and radius. */
  near: (point: Vec2, range: number) => Obstacle[];
  /** Enemies with the same key avoid the same things. */
  key: string;
  /** Who walks here. Somebody known keeps a chosen way for a moment. */
  walker?: object;
};
type Plan = { goal: Vec2; point: Vec2; patience: number };
const OPEN_GROUND: Surroundings = { near: () => [], key: "" };
/** A body that touches a trunk may still walk along it. */
const TOUCH = 0.05;
/** Somebody who already stands closer to the thing is not kept away from there. */
function isInWay(way: Segment, { position, radius }: Obstacle) {
  const room = Math.min(
    radius,
    distance(way.a, position),
    distance(way.b, position),
  );
  return gapToPoint(position, way) < room - TOUCH;
}
/** A free place close to this point. */
function stageNear({ x, z }: Vec2, { near }: Surroundings): Vec2 {
  const stage = {
    x: Math.round(x / STAGE_GRID) * STAGE_GRID,
    z: Math.round(z / STAGE_GRID) * STAGE_GRID,
  };
  const [round] = near(stage, 0).sort((a, b) => b.radius - a.radius);
  return round
    ? towards(
        round.position,
        angleTo(round.position, stage),
        round.radius + OPEN_MARGIN,
      )
    : stage;
}
/** Everything built that bodies cannot walk through. Nobody can break it. */
export class Barriers {
  private walls: Segment[] = [];
  private towers: Structure[] = [];
  private structures: Structure[] | null = null;
  private hasTable = false;
  private openGates = "";
  private readonly fields = new Map<string, DistanceField>();
  private plans = new WeakMap<object, Plan>();
  /** `structures` is replaced with every change, so its identity tells about news. */
  sync(
    state: Pick<State, "structures" | "tableLogs">,
    openGateIds: string[] = [],
  ) {
    const hasTable = isTableBuilt(state);
    const openGates = openGateIds.join();
    const isUnchanged =
      state.structures === this.structures &&
      hasTable === this.hasTable &&
      openGates === this.openGates;
    if (isUnchanged) return;
    this.structures = state.structures;
    this.hasTable = hasTable;
    this.openGates = openGates;
    this.towers = state.structures.filter(({ kind }) => kind === "tower");
    this.walls = [
      ...state.structures
        .filter(
          (structure) =>
            isBlocking(structure) && !openGateIds.includes(structure.id),
        )
        .flatMap(outlineOf),
      ...(hasTable ? [TABLE, GRINDER].flatMap(wallsOf) : []),
    ];
    this.forgetWays();
  }
  /** Corrects a step on the ground, so that it ends on the same side of every wall. */
  stop(from: Vec2, to: Vec2): Vec2 {
    const trap = this.towers.find((tower) => isInside(towerBox(tower), from));
    if (trap) return ladderFoot(trap);
    const step = { a: from, b: to };
    const near = this.walls.filter(
      (wall) => gapBetween(step, wall) < BODY_RADIUS,
    );
    if (!near.length) return to;
    let place = near.some((wall) => crosses(step, wall)) ? from : to;
    for (const wall of near) {
      const edge = closestPoint(place, wall);
      if (distance(edge, place) < BODY_RADIUS)
        place = towards(edge, angleTo(edge, place), BODY_RADIUS);
    }
    const corrected = { a: from, b: place };
    return this.walls.some((wall) => crosses(corrected, wall)) ? from : place;
  }
  /** Trees fell or grew: the known ways are out of date. */
  forgetWays() {
    this.fields.clear();
    this.plans = new WeakMap();
  }
  /** The point to walk to now, so that the way around everything solid ends at the goal. */
  detour(from: Vec2, goal: Vec2, surroundings = OPEN_GROUND): Vec2 {
    const isFar = distance(from, goal) > FIELD_REACH;
    const next = isFar
      ? towards(from, angleTo(from, goal), STAGE_LENGTH)
      : goal;
    if (this.isFree(from, next, surroundings)) return goal;
    const stage = isFar ? stageNear(next, surroundings) : goal;
    return this.keptPoint(from, stage, surroundings) ?? goal;
  }
  /** Two ways can be almost equal. Without a memory, an enemy between them would stand still. */
  private keptPoint(from: Vec2, goal: Vec2, surroundings: Surroundings) {
    const { walker } = surroundings;
    const plan = walker && this.plans.get(walker);
    const isKept =
      plan &&
      plan.patience > 0 &&
      distance(plan.goal, goal) < 1 &&
      distance(plan.point, from) > STAGE_ARRIVAL &&
      !this.walls.some((wall) => crosses({ a: from, b: plan.point }, wall));
    if (isKept) {
      plan.patience--;
      return plan.point;
    }
    const point = this.nextPoint(from, goal, surroundings);
    if (walker && point)
      this.plans.set(walker, { goal, point, patience: PATIENCE });
    return point;
  }
  /** The furthest point of the way that can be reached in a straight line. */
  private nextPoint(from: Vec2, goal: Vec2, surroundings: Surroundings) {
    const rounds = surroundings.near(from, WAY_RADIUS);
    const way = this.wayTo(goal, from, { ...surroundings, rounds });
    const furthest = [...way]
      .reverse()
      .find((point) => this.isWide(from, point, rounds));
    return furthest ?? way[0];
  }
  private isFree(from: Vec2, goal: Vec2, { near }: Surroundings) {
    const middle = { x: (from.x + goal.x) / 2, z: (from.z + goal.z) / 2 };
    const length = distance(from, goal);
    const rounds = near(middle, length / 2);
    if (this.isWide(from, goal, rounds)) return true;
    const way = { a: from, b: goal };
    return (
      length < ARRIVAL_DISTANCE &&
      !rounds.some((round) => isInWay(way, round)) &&
      !this.walls.some((wall) => crosses(way, wall))
    );
  }
  private isWide(a: Vec2, b: Vec2, rounds: Obstacle[]) {
    const way = { a, b };
    return (
      this.walls.every((wall) => gapBetween(way, wall) > WALL_ROOM) &&
      !rounds.some((round) => isInWay(way, round))
    );
  }
  /** Small cells are only worth their time when the large ones show no way. */
  private wayTo(
    goal: Vec2,
    from: Vec2,
    { rounds, ...surroundings }: Surroundings & { rounds: Obstacle[] },
  ) {
    const blockers = { walls: this.walls, rounds };
    const coarse = this.fieldFor(goal, surroundings, COARSE);
    const way = coarse.wayFrom(from, blockers);
    if (way.length) return way;
    return this.fieldFor(goal, surroundings, FINE).wayFrom(from, blockers);
  }
  private fieldFor(
    goal: Vec2,
    { near, key: kind }: Surroundings,
    cellSize: number,
  ) {
    const place = [Math.floor(goal.x), Math.floor(goal.z)];
    const key = [...place, kind, cellSize].join(":");
    const field =
      this.fields.get(key) ??
      new DistanceField(
        goal,
        { walls: this.walls, rounds: near(goal, FIELD_RADIUS) },
        cellSize,
      );
    // The last used field moves to the end, so the oldest one is always the first.
    this.fields.delete(key);
    this.fields.set(key, field);
    if (this.fields.size > MAX_FIELDS)
      this.fields.delete(this.fields.keys().next().value!);
    return field;
  }
}
