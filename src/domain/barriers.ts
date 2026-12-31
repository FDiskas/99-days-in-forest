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
import type { State, Structure, Vec2 } from "./types";
/** Bodies stay this far from a wall. */
const BODY_RADIUS = 0.45;
/** A straight way needs this much room on both sides. */
const WAY_RADIUS = 0.4;
/** With cells of one metre, this radius leaves no gap between the cells next to a wall. */
const BLOCKED_RADIUS = 0.55;
/** Width of the searched area in metres. The goal lies in its middle. */
const FIELD_SIZE = 72;
const MAX_FIELDS = 24;
const LONGEST_LOOK_AHEAD = 14;
const ARRIVAL_DISTANCE = 2.5;
const UNREACHED = -1;
const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
/** The number of steps from every cell around a goal to this goal. */
class DistanceField {
  private readonly steps = new Int16Array(FIELD_SIZE * FIELD_SIZE).fill(
    UNREACHED,
  );
  private readonly left: number;
  private readonly top: number;
  constructor(goal: Vec2, walls: Segment[]) {
    this.left = Math.floor(goal.x) - FIELD_SIZE / 2;
    this.top = Math.floor(goal.z) - FIELD_SIZE / 2;
    this.spread(this.startCells(goal, walls), this.blockedCells(walls));
  }
  private index(column: number, row: number) {
    const isOutside =
      column < 0 || row < 0 || column >= FIELD_SIZE || row >= FIELD_SIZE;
    return isOutside ? -1 : row * FIELD_SIZE + column;
  }
  private centre(cell: number): Vec2 {
    return {
      x: this.left + (cell % FIELD_SIZE) + 0.5,
      z: this.top + Math.floor(cell / FIELD_SIZE) + 0.5,
    };
  }
  private cellsAround({ x, z }: Vec2, range: number) {
    const column = Math.floor(x) - this.left,
      row = Math.floor(z) - this.top;
    const cells: number[] = [];
    for (let dz = -range; dz <= range; dz++)
      for (let dx = -range; dx <= range; dx++) {
        const cell = this.index(column + dx, row + dz);
        if (cell >= 0) cells.push(cell);
      }
    return cells;
  }
  private blockedCells(walls: Segment[]) {
    const blocked = new Uint8Array(FIELD_SIZE * FIELD_SIZE);
    for (const wall of walls) {
      const middle = {
        x: (wall.a.x + wall.b.x) / 2,
        z: (wall.a.z + wall.b.z) / 2,
      };
      const range = Math.ceil(distance(wall.a, wall.b) / 2) + 1;
      for (const cell of this.cellsAround(middle, range))
        if (gapToPoint(this.centre(cell), wall) < BLOCKED_RADIUS)
          blocked[cell] = 1;
    }
    return blocked;
  }
  /** The goal can stand close to a wall. Only cells on its side of the wall count. */
  private startCells(goal: Vec2, walls: Segment[]) {
    return this.cellsAround(goal, 1).filter((cell) => {
      const way = { a: this.centre(cell), b: goal };
      return !walls.some((wall) => crosses(way, wall));
    });
  }
  private spread(queue: number[], blocked: Uint8Array) {
    queue = queue.filter((cell) => !blocked[cell]);
    for (const cell of queue) this.steps[cell] = 0;
    for (let i = 0; i < queue.length; i++) {
      const cell = queue[i]!;
      for (const next of this.neighbours(cell)) {
        if (blocked[next] || this.steps[next] !== UNREACHED) continue;
        this.steps[next] = this.steps[cell]! + 1;
        queue.push(next);
      }
    }
  }
  private neighbours(cell: number) {
    const column = cell % FIELD_SIZE,
      row = Math.floor(cell / FIELD_SIZE);
    return NEIGHBOURS.map(([dx, dz]) =>
      this.index(column + dx, row + dz),
    ).filter((next) => next >= 0);
  }
  private closest(cells: number[]) {
    const reached = cells.filter((cell) => this.steps[cell] !== UNREACHED);
    return reached.length
      ? reached.reduce((best, cell) =>
          this.steps[cell]! < this.steps[best]! ? cell : best,
        )
      : null;
  }
  /** The points on the way to the goal. Empty when no way exists. */
  wayFrom(start: Vec2, walls: Segment[]): Vec2[] {
    const open = this.cellsAround(start, 1).filter((cell) => {
      const way = { a: start, b: this.centre(cell) };
      return !walls.some((wall) => crosses(way, wall));
    });
    const way: Vec2[] = [];
    let cell = this.closest(open);
    while (cell !== null && way.length < LONGEST_LOOK_AHEAD) {
      way.push(this.centre(cell));
      if (!this.steps[cell]) break;
      cell = this.closest(this.neighbours(cell));
    }
    return way;
  }
}
/** Everything built that bodies cannot walk through. Nobody can break it. */
export class Barriers {
  private walls: Segment[] = [];
  private towers: Structure[] = [];
  private structures: Structure[] | null = null;
  private hasTable = false;
  private openGates = "";
  private readonly fields = new Map<string, DistanceField>();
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
    this.fields.clear();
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
  /** The point to walk to now, so that the way around the walls ends at the goal. */
  detour(from: Vec2, goal: Vec2): Vec2 {
    if (this.isFree(from, goal)) return goal;
    const way = this.fieldFor(goal).wayFrom(from, this.walls);
    const furthest = [...way]
      .reverse()
      .find((point) => this.isWide(from, point));
    return furthest ?? way[0] ?? goal;
  }
  private isFree(from: Vec2, goal: Vec2) {
    if (this.isWide(from, goal)) return true;
    const isAlmostThere = distance(from, goal) < ARRIVAL_DISTANCE;
    const way = { a: from, b: goal };
    return isAlmostThere && !this.walls.some((wall) => crosses(way, wall));
  }
  private isWide(a: Vec2, b: Vec2) {
    return this.walls.every((wall) => gapBetween({ a, b }, wall) > WAY_RADIUS);
  }
  private fieldFor(goal: Vec2) {
    const key = Math.floor(goal.x) + ":" + Math.floor(goal.z);
    const known = this.fields.get(key);
    if (known) return known;
    if (this.fields.size >= MAX_FIELDS) this.fields.clear();
    const field = new DistanceField(goal, this.walls);
    this.fields.set(key, field);
    return field;
  }
}
