import { distance } from "./math";
import { crosses, gapToPoint, type Segment } from "./segments";
import type { Obstacle, Vec2 } from "./types";
/** What stands in the way: thin walls, and round things with the room for a body. */
export type Blockers = { walls: Segment[]; rounds: Obstacle[] };
/** Bodies stay this far from a wall. */
export const BODY_RADIUS = 0.45;
/** A wall blocks cells up to this share of their width, so that no way leaks through it. */
const LEAK_SHARE = 0.55;
/** Width of the searched area in metres. The goal lies in its middle. */
const FIELD_SIZE = 96;
/** Widths of a cell in metres. Small cells also find narrow gaps, but take longer. */
export const COARSE = 1;
export const FINE = 0.5;
/** From every start that is closer than this, the field knows a way with some detour. */
export const FIELD_REACH = FIELD_SIZE / 2 - 8;
/** The corners of the searched area are this far from the goal. */
export const FIELD_RADIUS = (FIELD_SIZE / 2) * Math.SQRT2;
/** A way is given for this many metres, or for more on a diagonal. */
const LONGEST_LOOK_AHEAD = 14;
/** No point of a way is further from its start, in metres. */
export const WAY_RADIUS = (LONGEST_LOOK_AHEAD + 1) * Math.SQRT2;
/** A first step that only touches the outer part of this space slides along the trunk. */
const GRAZE = 0.8;
const UNREACHED = -1;
/** Whole numbers close to the lengths 1 and √2. */
const STRAIGHT_COST = 5;
const DIAGONAL_COST = 7;
const SIDES = [-1, 1] as const;
type Step = { cell: number; cost: number };
/** The length of the shortest way from every cell around a goal to this goal. */
export class DistanceField {
  /** Cells in one row. */
  private readonly width: number;
  private readonly costs: Int32Array;
  private readonly blocked: Uint8Array;
  private readonly left: number;
  private readonly top: number;
  constructor(
    goal: Vec2,
    blockers: Blockers,
    private readonly cellSize: number,
  ) {
    this.width = FIELD_SIZE / cellSize;
    this.costs = new Int32Array(this.width ** 2).fill(UNREACHED);
    this.blocked = new Uint8Array(this.width ** 2);
    this.left = Math.floor(goal.x) - FIELD_SIZE / 2;
    this.top = Math.floor(goal.z) - FIELD_SIZE / 2;
    this.block(blockers);
    this.spread(
      this.openCells(goal, blockers.walls).filter(
        (cell) => !this.blocked[cell],
      ),
    );
  }
  /** The points on the way to the goal. Empty when no way exists. */
  wayFrom(start: Vec2, blockers: Blockers): Vec2[] {
    const way: Vec2[] = [];
    let cell = this.firstCell(start, blockers);
    while (cell !== null && way.length * this.cellSize < LONGEST_LOOK_AHEAD) {
      way.push(this.centre(cell));
      if (!this.costs[cell]) break;
      cell = this.closest(this.stepsFrom(cell).map((step) => step.cell));
    }
    return way;
  }
  /** The neighbouring cell with the shortest way to the goal, but never one behind a trunk. */
  private firstCell(start: Vec2, { walls, rounds }: Blockers) {
    const cells = this.openCells(start, walls).filter((cell) => {
      const step = { a: start, b: this.centre(cell) };
      const isBehindTrunk = rounds.some(
        ({ position, radius }) =>
          gapToPoint(position, step) <
          Math.min(radius, distance(position, start)) * GRAZE,
      );
      return this.costs[cell] !== UNREACHED && !isBehindTrunk;
    });
    const length = (cell: number) =>
      this.costs[cell]! +
      (STRAIGHT_COST * distance(start, this.centre(cell))) / this.cellSize;
    return cells.length
      ? cells.reduce((best, cell) =>
          length(cell) < length(best) ? cell : best,
        )
      : null;
  }
  private index(column: number, row: number) {
    const isOutside =
      column < 0 || row < 0 || column >= this.width || row >= this.width;
    return isOutside ? -1 : row * this.width + column;
  }
  private centre(cell: number): Vec2 {
    return {
      x: this.left + ((cell % this.width) + 0.5) * this.cellSize,
      z: this.top + (Math.floor(cell / this.width) + 0.5) * this.cellSize,
    };
  }
  /** A square of cells that holds every cell within this many metres. */
  private cellsAround({ x, z }: Vec2, metres: number) {
    const column = Math.floor((x - this.left) / this.cellSize),
      row = Math.floor((z - this.top) / this.cellSize);
    const range = Math.ceil(metres / this.cellSize);
    const cells: number[] = [];
    for (let dz = -range; dz <= range; dz++)
      for (let dx = -range; dx <= range; dx++) {
        const cell = this.index(column + dx, row + dz);
        if (cell >= 0) cells.push(cell);
      }
    return cells;
  }
  /** The cells next to a point, but only those on its side of a wall. */
  private openCells(point: Vec2, walls: Segment[]) {
    return this.cellsAround(point, this.cellSize).filter((cell) => {
      const way = { a: point, b: this.centre(cell) };
      return !walls.some((wall) => crosses(way, wall));
    });
  }
  private block({ walls, rounds }: Blockers) {
    const room = Math.max(BODY_RADIUS, this.cellSize * LEAK_SHARE);
    for (const wall of walls) {
      const middle = {
        x: (wall.a.x + wall.b.x) / 2,
        z: (wall.a.z + wall.b.z) / 2,
      };
      const range = distance(wall.a, wall.b) / 2 + room;
      for (const cell of this.cellsAround(middle, range))
        if (gapToPoint(this.centre(cell), wall) < room) this.blocked[cell] = 1;
    }
    for (const { position, radius } of rounds)
      for (const cell of this.cellsAround(position, radius))
        if (distance(this.centre(cell), position) < radius)
          this.blocked[cell] = 1;
  }
  /** Visits the cells in the order of their distance, with one list of cells per distance. */
  private spread(goals: number[]) {
    for (const cell of goals) this.costs[cell] = 0;
    const waves: number[][] = [goals];
    for (let cost = 0; cost < waves.length; cost++)
      for (const cell of waves[cost] ?? []) {
        if (this.costs[cell] !== cost) continue;
        for (const step of this.stepsFrom(cell)) {
          const total = cost + step.cost;
          const known = this.costs[step.cell]!;
          if (known !== UNREACHED && known <= total) continue;
          this.costs[step.cell] = total;
          (waves[total] ??= []).push(step.cell);
        }
      }
  }
  /** The open neighbours of a cell. A diagonal step must not cut a blocked corner. */
  private stepsFrom(cell: number) {
    const column = cell % this.width,
      row = Math.floor(cell / this.width);
    const steps: Step[] = [];
    const open = (dx: number, dz: number) => {
      const next = this.index(column + dx, row + dz);
      return next >= 0 && !this.blocked[next] ? next : -1;
    };
    const add = (next: number, cost: number) => {
      if (next >= 0) steps.push({ cell: next, cost });
    };
    for (const side of SIDES) {
      add(open(side, 0), STRAIGHT_COST);
      add(open(0, side), STRAIGHT_COST);
      for (const other of SIDES)
        if (open(side, 0) >= 0 && open(0, other) >= 0)
          add(open(side, other), DIAGONAL_COST);
    }
    return steps;
  }
  private closest(cells: number[]) {
    const reached = cells.filter((cell) => this.costs[cell] !== UNREACHED);
    return reached.length
      ? reached.reduce((best, cell) =>
          this.costs[cell]! < this.costs[best]! ? cell : best,
        )
      : null;
  }
}
