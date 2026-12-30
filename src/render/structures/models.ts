import type * as THREE from "three";
import {
  FENCE_HEIGHT,
  FENCE_LENGTH,
  GRINDER,
  TABLE,
  TOWER_HALF,
  TOWER_HEIGHT,
} from "../../domain/structures";
import { board, join, picket, pole } from "./timber";
/** Height of the ground at a place of the model, seen from its middle. */
export type LocalGround = (across: number, along: number) => number;
export const flatGround: LocalGround = () => 0;
/** Every model has one geometry for each material that it uses. */
export type Model = Partial<
  Record<"wood" | "dark" | "metal", THREE.BufferGeometry>
>;
export const TORCH_HEIGHT = 1.75;
export const BLADE_HEIGHT = 0.86;
const PICKETS = 12;
const PICKET_GAP = 0.015;
const BURIED = 0.35;
export function fenceModel(ground: LocalGround): Model {
  const width = FENCE_LENGTH / PICKETS;
  const pickets = Array.from({ length: PICKETS }, (_, i) => {
    const x = (i + 0.5) * width - FENCE_LENGTH / 2;
    const unevenness = 0.05 * Math.sin(i * 5.3);
    return picket(
      [width - PICKET_GAP, FENCE_HEIGHT + unevenness + BURIED, 0.055],
      [x, ground(x, 0) - BURIED, 0.02 * Math.sin(i * 3.1)],
    );
  });
  const left = ground(-FENCE_LENGTH / 2, 0),
    right = ground(FENCE_LENGTH / 2, 0);
  const slope = Math.atan2(right - left, FENCE_LENGTH);
  const rails = [0.55, FENCE_HEIGHT - 0.6].map((height) =>
    board({
      size: [Math.hypot(FENCE_LENGTH, right - left), 0.14, 0.07],
      at: [0, (left + right) / 2 + height, -0.075],
      turn: [0, 0, slope],
    }),
  );
  return { wood: join([...pickets, ...rails]) };
}
export function torchModel(): Model {
  return {
    wood: pole([0.04, TORCH_HEIGHT + BURIED], {
      at: [0, (TORCH_HEIGHT - BURIED) / 2, 0],
    }),
    dark: pole([0.085, 0.26], { at: [0, TORCH_HEIGHT - 0.06, 0] }),
  };
}
const LEG_DEPTH = 1.2;
const RAIL_TOP = TOWER_HEIGHT + 1;
const LADDER_WIDTH = 0.72;
const RUNG_GAP = 0.36;
const OPENING = 1.3;
function towerLegs() {
  const length = RAIL_TOP + LEG_DEPTH;
  return [-1, 1].flatMap((x) =>
    [-1, 1].map((z) =>
      board({
        size: [0.18, length, 0.18],
        at: [
          x * (TOWER_HALF - 0.09),
          (RAIL_TOP - LEG_DEPTH) / 2,
          z * (TOWER_HALF - 0.09),
        ],
      }),
    ),
  );
}
function towerBraces() {
  const width = TOWER_HALF * 2 - 0.2;
  const height = TOWER_HEIGHT - 0.7;
  const length = Math.hypot(width, height);
  const angle = Math.atan2(height, width);
  const middle = height / 2 + 0.3;
  const edge = TOWER_HALF - 0.03;
  return [angle, -angle].flatMap((tilt) => [
    board({
      size: [length, 0.12, 0.05],
      at: [0, middle, -edge],
      turn: [0, 0, tilt],
    }),
    ...[-edge, edge].map((x) =>
      board({
        size: [0.05, 0.12, length],
        at: [x, middle, 0],
        turn: [tilt, 0, 0],
      }),
    ),
  ]);
}
function platform() {
  const count = 11;
  const width = (TOWER_HALF * 2) / count;
  const floor = Array.from({ length: count }, (_, i) =>
    board({
      size: [width - 0.012, 0.06, TOWER_HALF * 2 + 0.12],
      at: [(i + 0.5) * width - TOWER_HALF, TOWER_HEIGHT - 0.03, 0],
    }),
  );
  const beams = [-1, 1].map((z) =>
    board({
      size: [TOWER_HALF * 2 + 0.1, 0.18, 0.12],
      at: [0, TOWER_HEIGHT - 0.15, z * (TOWER_HALF - 0.06)],
    }),
  );
  return [...floor, ...beams];
}
function towerRails() {
  const cheek = TOWER_HALF - OPENING / 2;
  return [0.5, 1].flatMap((lift) => {
    const y = TOWER_HEIGHT + lift;
    return [
      board({
        size: [TOWER_HALF * 2, 0.1, 0.05],
        at: [0, y, -TOWER_HALF + 0.03],
      }),
      ...[-1, 1].flatMap((side) => [
        board({
          size: [0.05, 0.1, TOWER_HALF * 2],
          at: [side * (TOWER_HALF - 0.03), y, 0],
        }),
        board({
          size: [cheek, 0.1, 0.05],
          at: [side * (TOWER_HALF - cheek / 2), y, TOWER_HALF - 0.03],
        }),
      ]),
    ];
  });
}
function ladder() {
  const z = TOWER_HALF + 0.12;
  const length = RAIL_TOP + 0.5;
  const sides = [-1, 1].map((side) =>
    board({
      size: [0.08, length, 0.08],
      at: [(side * LADDER_WIDTH) / 2, length / 2 - 0.5, z],
    }),
  );
  const rungs = Array.from(
    { length: Math.floor(TOWER_HEIGHT / RUNG_GAP) },
    (_, i) =>
      board({
        size: [LADDER_WIDTH, 0.05, 0.05],
        at: [0, (i + 1) * RUNG_GAP - 0.08, z],
      }),
  );
  return [...sides, ...rungs];
}
export const towerModel = (): Model => ({
  wood: join([
    ...towerLegs(),
    ...towerBraces(),
    ...platform(),
    ...towerRails(),
    ...ladder(),
  ]),
});
/** Four legs, their cross-beams and a top of boards. */
function bench(
  { halfWidth, halfDepth }: typeof TABLE,
  { height, boards }: { height: number; boards: number },
) {
  const depth = (halfDepth * 2) / boards;
  const top = Array.from({ length: boards }, (_, i) =>
    board({
      size: [halfWidth * 2, 0.07, depth - 0.01],
      at: [0, height - 0.035, (i + 0.5) * depth - halfDepth],
    }),
  );
  const legs = [-1, 1].flatMap((x) =>
    [-1, 1].map((z) =>
      board({
        size: [0.1, height + 0.2, 0.1],
        at: [
          x * (halfWidth - 0.12),
          (height - 0.07 - 0.2) / 2,
          z * (halfDepth - 0.1),
        ],
      }),
    ),
  );
  const beams = [-1, 1].map((x) =>
    board({
      size: [0.06, 0.12, halfDepth * 2 - 0.15],
      at: [x * (halfWidth - 0.12), 0.3, 0],
    }),
  );
  return [...top, ...legs, ...beams];
}
export const tableModel = (): Model => ({
  wood: join([
    ...bench(TABLE, { height: 0.9, boards: 4 }),
    board({ size: [1.65, 0.05, 0.5], at: [0, 0.33, 0] }),
    // A plank in work and the handle of the hammer.
    board({
      size: [1.1, 0.04, 0.2],
      at: [-0.3, 0.92, 0.1],
      turn: [0, 0.16, 0],
    }),
    board({
      size: [0.36, 0.035, 0.035],
      at: [0.6, 0.93, 0],
      turn: [0, 0.7, 0],
    }),
  ]),
  metal: board({
    size: [0.07, 0.07, 0.17],
    at: [0.74, 0.95, -0.12],
    turn: [0, 0.7, 0],
  }),
});
export const grinderModel = (): Model => ({
  wood: join([
    ...bench(GRINDER, { height: BLADE_HEIGHT, boards: 3 }),
    board({ size: [0.05, 0.09, 0.86], at: [0.3, BLADE_HEIGHT + 0.045, 0] }),
    board({ size: [0.5, 0.42, 0.5], at: [0, 0.45, 0] }),
  ]),
  metal: join([
    pole([0.17, 0.05], { at: [0.68, 0.5, 0.1], turn: [0, 0, Math.PI / 2] }),
    pole([0.018, 0.2], { at: [0.77, 0.62, 0.1], turn: [0, 0, Math.PI / 2] }),
  ]),
});
