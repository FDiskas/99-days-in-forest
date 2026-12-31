import type * as THREE from "three";
import {
  FENCE_HEIGHT,
  FENCE_LENGTH,
  GRINDER,
  RADIO,
  TABLE,
  TOWER_HALF,
  TOWER_HEIGHT,
} from "../../domain/structures";
import { board, join, picket, pole, stake, turned } from "./timber";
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
const POST_HEIGHT = 3.05;
const POST_WIDTH = 0.2;
const LEAF_WIDTH = FENCE_LENGTH / 2 - POST_WIDTH;
const LEAF_BOARDS = 5;
/** The leaves must not scrape over the ground when they swing. */
const LEAF_CLEARANCE = 0.09;
const LEAF_HEIGHT = 2.45;
/** The hinges of the leaves are this far from the middle of the gate. */
export const GATE_HINGE = LEAF_WIDTH;
/** Two posts with a beam above the way. */
export function gateFrameModel(ground: LocalGround): Model {
  const posts = [-1, 1].map((side) => {
    const x = side * (FENCE_LENGTH / 2 - POST_WIDTH / 2);
    const foot = ground(x, 0) - BURIED;
    return board({
      size: [POST_WIDTH, POST_HEIGHT - foot, POST_WIDTH],
      at: [x, (POST_HEIGHT + foot) / 2, 0],
    });
  });
  const beam = board({
    size: [FENCE_LENGTH + 0.3, 0.2, 0.16],
    at: [0, POST_HEIGHT - 0.06, 0],
  });
  return { wood: join([...posts, beam]) };
}
/**
 * One leaf, seen from its hinge.
 * @param side The side of the hinge: -1 or 1. The leaf reaches to the middle.
 */
export function gateLeafModel(side: -1 | 1, ground: LocalGround): Model {
  const inwards = -side;
  const width = LEAF_WIDTH / LEAF_BOARDS;
  const across = Array.from(
    { length: LEAF_BOARDS },
    (_, i) => inwards * (i + 0.5) * width,
  );
  const foot =
    Math.max(...across.map((x) => ground(side * GATE_HINGE + x, 0))) +
    LEAF_CLEARANCE;
  const height = LEAF_HEIGHT - foot;
  const planks = across.map((x) =>
    board({
      size: [width - PICKET_GAP, height, 0.05],
      at: [x, foot + height / 2, 0],
    }),
  );
  const middle = (inwards * LEAF_WIDTH) / 2;
  const [low, high] = [foot + 0.35, LEAF_HEIGHT - 0.35];
  const rails = [low, high].map((y) =>
    board({ size: [LEAF_WIDTH - 0.04, 0.15, 0.05], at: [middle, y, -0.05] }),
  );
  const rise = high - low - 0.15;
  const brace = board({
    size: [Math.hypot(LEAF_WIDTH - 0.2, rise), 0.12, 0.045],
    at: [middle, (low + high) / 2, -0.05],
    turn: [0, 0, inwards * Math.atan2(rise, LEAF_WIDTH - 0.2)],
  });
  const hinges = [low, high].map((y) =>
    board({
      size: [0.6, 0.06, 0.02],
      at: [inwards * 0.3, y, 0.036],
    }),
  );
  return { wood: join([...planks, ...rails, brace]), dark: join(hinges) };
}
export function torchModel(): Model {
  return {
    wood: pole([0.04, TORCH_HEIGHT + BURIED], {
      at: [0, (TORCH_HEIGHT - BURIED) / 2, 0],
    }),
    dark: pole([0.085, 0.26], { at: [0, TORCH_HEIGHT - 0.06, 0] }),
  };
}
const TRAP_HALF = 0.62;
const TRAP_BOARDS = 5;
const STAKES_IN_ROW = 4;
/** Sharpened stakes that lean to all sides out of a base of boards. */
export function trapModel(): Model {
  const width = (TRAP_HALF * 2) / TRAP_BOARDS;
  const base = Array.from({ length: TRAP_BOARDS }, (_, i) =>
    board({
      size: [TRAP_HALF * 2, 0.05, width - 0.03],
      at: [0, 0.06, (i + 0.5) * width - TRAP_HALF],
    }),
  );
  const beams = [-1, 1].map((x) =>
    board({
      size: [0.09, 0.09, TRAP_HALF * 2],
      at: [x * (TRAP_HALF - 0.2), 0.01, 0],
    }),
  );
  const step = (TRAP_HALF * 2) / STAKES_IN_ROW;
  const stakes = Array.from({ length: STAKES_IN_ROW ** 2 }, (_, i) => {
    const x = ((i % STAKES_IN_ROW) + 0.5) * step - TRAP_HALF;
    const z = (Math.floor(i / STAKES_IN_ROW) + 0.5) * step - TRAP_HALF;
    const length = 0.4 + 0.07 * Math.sin(i * 5.7);
    return stake([0.042, length], {
      at: [x * 1.12, 0.07 + length / 2, z * 1.12],
      turn: [z * 0.75, 0, -x * 0.75],
    });
  });
  return { wood: join([...base, ...beams, ...stakes]) };
}
const BELL_POST = 2.35;
const BELL_ARM = 0.72;
/** An iron bell under the arm of a post. */
export function bellModel(): Model {
  const top = BELL_POST - 0.16;
  const bellAt: THREE.Vector3Tuple = [BELL_ARM - 0.14, top - 0.42, 0];
  return {
    wood: join([
      board({
        size: [0.14, BELL_POST + BURIED, 0.14],
        at: [0, (BELL_POST - BURIED) / 2, 0],
      }),
      board({
        size: [BELL_ARM + 0.2, 0.11, 0.11],
        at: [BELL_ARM / 2, top, 0],
      }),
      board({
        size: [0.62, 0.08, 0.07],
        at: [0.23, top - 0.26, 0],
        turn: [0, 0, Math.PI / 4],
      }),
    ]),
    metal: turned(
      [
        [0.001, 0.32],
        [0.06, 0.31],
        [0.1, 0.26],
        [0.125, 0.12],
        [0.15, 0.04],
        [0.2, 0],
        [0.17, 0.01],
        [0.12, 0.05],
        [0.001, 0.2],
      ],
      bellAt,
    ),
    dark: join([
      pole([0.012, 0.16], { at: [bellAt[0], top - 0.1, 0] }),
      pole([0.035, 0.09], { at: [bellAt[0], bellAt[1], 0] }),
    ]),
  };
}
const CRATE_WIDTH = 0.62;
const CRATE_HEIGHT = 0.5;
const CRATE_BOARD = 0.03;
/** A closed box of boards with battens on its corners and a brace on every side. */
export function crateModel(): Model {
  const rows = 3;
  const row = CRATE_HEIGHT / rows;
  const half = CRATE_WIDTH / 2;
  const battenWidth = 0.075;
  const inner = CRATE_WIDTH - battenWidth * 2;
  const rise = CRATE_HEIGHT - battenWidth;
  const side = [
    ...Array.from({ length: rows }, (_, i) =>
      board({
        size: [CRATE_WIDTH, row - 0.012, CRATE_BOARD],
        at: [0, (i + 0.5) * row, half - CRATE_BOARD / 2],
      }),
    ),
    ...[-1, 1].map((x) =>
      board({
        size: [battenWidth, CRATE_HEIGHT, CRATE_BOARD],
        at: [x * (half - battenWidth / 2), CRATE_HEIGHT / 2, half + 0.013],
      }),
    ),
    board({
      size: [Math.hypot(inner, rise) - 0.04, 0.06, 0.02],
      at: [0, CRATE_HEIGHT / 2, half + 0.009],
      turn: [0, 0, Math.atan2(rise, inner)],
    }),
  ];
  const walls = [0, 1, 2, 3].flatMap((quarter) =>
    side.map((part) => part.clone().rotateY((quarter * Math.PI) / 2)),
  );
  for (const part of side) part.dispose();
  const planks = 4;
  const width = (CRATE_WIDTH + 0.05) / planks;
  const lid = Array.from({ length: planks }, (_, i) =>
    board({
      size: [CRATE_WIDTH + 0.05, CRATE_BOARD, width - 0.01],
      at: [0, CRATE_HEIGHT + CRATE_BOARD / 2, (i + 0.5 - planks / 2) * width],
    }),
  );
  const battens = [-1, 1].map((x) =>
    board({
      size: [battenWidth, 0.025, CRATE_WIDTH],
      at: [x * (half - battenWidth), CRATE_HEIGHT + CRATE_BOARD + 0.012, 0],
    }),
  );
  const inside = CRATE_WIDTH - CRATE_BOARD * 2 - 0.005;
  return {
    wood: join([...walls, ...lid, ...battens]),
    // Darkness behind the gaps of the boards.
    dark: board({
      size: [inside, CRATE_HEIGHT - 0.02, inside],
      at: [0, CRATE_HEIGHT / 2, 0],
    }),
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
/** The small table that carries the radio. */
export const radioStandModel = (): Model => ({
  wood: join(bench(RADIO, { height: 0.62, boards: 3 })),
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
