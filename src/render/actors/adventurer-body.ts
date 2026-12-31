import type { BufferGeometry, Vector3Tuple } from "three";
import type { Look } from "../../domain/types";
import {
  band,
  bar,
  box,
  loft,
  mergeBlocks,
  openShell,
  type Block,
  type Ring,
} from "./block-mesh";
import { JOINT_NAMES, MODEL_SCALE } from "./adventurer-skeleton";
import { headOf } from "./adventurer-heads";
import {
  ARM_GIRTH,
  LEG_GIRTH,
  PALETTE,
  piecesOf,
  rings,
  SHOULDER_X,
  SIDES,
  thin,
  type Piece,
  type Side,
} from "./body-pieces";
const WAIST: Vector3Tuple = [0, 1.05, 0];
type Opening = Ring & { gap: number };
/** The shapes in which the upper bodies differ. Heights start at the waist. */
type Figure = {
  shirt: Ring[];
  vest: Opening[];
  hem: Ring;
  collar: Ring;
  armhole: Ring;
  /** The open neck, from its lower end to the throat. */
  neck: Ring[];
  /** How far the strip with the buttons stands in front. */
  placket: number;
  hips: Ring[];
  belt: Ring;
};
const FIGURES: Record<Look, Figure> = {
  man: {
    shirt: rings(
      [-0.04, 0.215, 0.135],
      [0.1, 0.212, 0.14],
      [0.3, 0.232, 0.152],
      [0.44, 0.235, 0.14],
      [0.53, 0.17, 0.115],
      [0.58, 0.1, 0.09],
    ),
    vest: [
      { y: -0.05, rx: 0.25, rz: 0.17, gap: 0.42 },
      { y: 0.14, rx: 0.243, rz: 0.168, gap: 0.38 },
      { y: 0.32, rx: 0.262, rz: 0.175, gap: 0.4 },
      { y: 0.45, rx: 0.262, rz: 0.165, gap: 0.5 },
      { y: 0.54, rx: 0.2, rz: 0.142, gap: 0.72 },
      { y: 0.58, rx: 0.135, rz: 0.115, gap: 1 },
    ],
    hem: { y: -0.046, rx: 0.257, rz: 0.177 },
    collar: { y: 0.545, rx: 0.125, rz: 0.118 },
    armhole: { x: 0.243, y: 0.45, rx: 0.125, rz: 0.118 },
    neck: rings([0.43, 0.008, 0.012, 0.13], [0.57, 0.062, 0.03, 0.09]),
    placket: 0.15,
    hips: rings([0, 0.225, 0.15], [-0.08, 0.24, 0.158], [-0.15, 0.2, 0.13]),
    belt: { y: 0.005, rx: 0.247, rz: 0.17 },
  },
  woman: {
    shirt: rings(
      [-0.04, 0.2, 0.135],
      [0.09, 0.166, 0.12],
      [0.2, 0.18, 0.132, 0.006],
      [0.31, 0.202, 0.158, 0.02],
      [0.43, 0.2, 0.135, 0.008],
      [0.53, 0.145, 0.105],
      [0.58, 0.082, 0.078],
    ),
    vest: [
      { y: -0.05, rx: 0.232, rz: 0.168, gap: 0.46 },
      { y: 0.09, rx: 0.196, rz: 0.15, gap: 0.4 },
      { y: 0.2, rx: 0.21, rz: 0.162, gap: 0.42, z: 0.004 },
      { y: 0.32, rx: 0.23, rz: 0.182, gap: 0.46, z: 0.012 },
      { y: 0.45, rx: 0.226, rz: 0.16, gap: 0.54, z: 0.004 },
      { y: 0.54, rx: 0.172, rz: 0.134, gap: 0.74 },
      { y: 0.58, rx: 0.114, rz: 0.104, gap: 1 },
    ],
    hem: { y: -0.046, rx: 0.239, rz: 0.175 },
    collar: { y: 0.545, rx: 0.107, rz: 0.108 },
    armhole: { x: 0.212, y: 0.45, rx: 0.112, rz: 0.104 },
    neck: rings([0.41, 0.01, 0.014, 0.142], [0.57, 0.056, 0.03, 0.078]),
    placket: 0.166,
    hips: rings(
      [0, 0.205, 0.145],
      [-0.08, 0.246, 0.164],
      [-0.15, 0.208, 0.136],
    ),
    belt: { y: 0.005, rx: 0.232, rz: 0.168 },
  },
};
const HEM_HEIGHT = 0.032;
const COLLAR_HEIGHT = 0.085;
/** The points along one front edge of the vest, a little in front of it. */
const vestEdge = (vest: Opening[], side: Side) =>
  vest.map(({ y, rx, rz, gap, z = 0 }): Vector3Tuple => [
    side * rx * Math.sin(gap) ** 0.8,
    y,
    z + rz * Math.cos(gap) ** 0.8 + 0.004,
  ]);
function torso(figure: Figure, vest: string) {
  const { hem, collar, armhole, placket } = figure;
  const { shirt, shirtShade, skin, trim, eyeDark } = PALETTE;
  const chest = piecesOf("chest", { origin: WAIST });
  const seam = { width: 0.03, depth: 0.022 };
  return [
    chest(loft(figure.shirt, { sides: 12, rough: 0.02 }), shirt),
    // The open neck: skin, the edges of the slit and the buttons below it.
    chest(loft(figure.neck, { sides: 4 }), skin),
    chest(box(0.062, 0.22, 0.016).translate(0, 0.33, placket), shirtShade),
    ...[0.4, 0.34, 0.28].map((y) =>
      chest(
        loft(rings([-0.007, 0.014, 0.014], [0.007, 0.012, 0.012]), {
          sides: 6,
          boxy: 1,
        })
          .rotateX(Math.PI / 2)
          .translate(0, y, placket + 0.011),
        eyeDark,
      ),
    ),
    chest(
      openShell(
        [
          { ...collar, gap: 0.55 },
          {
            y: collar.y + COLLAR_HEIGHT,
            rx: collar.rx + 0.01,
            rz: collar.rz + 0.007,
            gap: 0.75,
          },
        ],
        { thickness: 0.022, sides: 8 },
      ),
      shirt,
    ),
    chest(openShell(figure.vest, { thickness: 0.03, sides: 12 }), vest, 1),
    chest(
      openShell(
        [
          { ...hem, y: hem.y - HEM_HEIGHT / 2, gap: 0.42 },
          { ...hem, y: hem.y + HEM_HEIGHT / 2, gap: 0.42 },
        ],
        { thickness: 0.02, sides: 12 },
      ),
      trim,
      0.6,
    ),
    ...SIDES.flatMap(([, side]) => {
      const edge = vestEdge(figure.vest, side);
      return [
        ...edge
          .slice(1)
          .map((point, i) => chest(bar(edge[i]!, point, seam), trim, 0.6)),
        chest(
          band({ ...armhole, x: 0, y: 0 }, { height: 0.035 })
            .rotateZ(Math.PI / 2 - side * 0.12)
            .translate(side * armhole.x!, armhole.y, 0),
          trim,
          0.6,
        ),
      ];
    }),
  ];
}
function waist(figure: Figure) {
  const { trousers, seam, leather, trim } = PALETTE;
  const hips = piecesOf("hips", { origin: WAIST });
  return [
    hips(loft(figure.hips, { sides: 10 }), trousers),
    hips(bar([0, 0, 0.155], [0, -0.13, 0.148], thin(0.022)), seam),
    hips(band(figure.belt, { height: 0.085 }), leather, 1),
    ...[-0.17, 0.17].map((x) =>
      hips(box(0.032, 0.105, 0.03).translate(x, 0.005, 0.148), trim, 0.6),
    ),
    ...[-0.12, 0.12].map((x) =>
      hips(box(0.032, 0.105, 0.03).translate(x, 0.005, -0.162), trim, 0.6),
    ),
  ];
}
/** A leather cuff with crossed straps, from its wide end near the elbow to the wrist. */
export function bracer<T extends Block>(
  add: (shape: BufferGeometry, color: string, wear?: number) => T,
) {
  const { darkLeather, trim } = PALETTE;
  const strap = { y: -0.44, rx: 0.086, rz: 0.084 };
  return [
    add(
      loft(
        rings(
          [-0.34, 0.09, 0.088],
          [-0.45, 0.079, 0.077],
          [-0.545, 0.066, 0.064],
        ),
      ),
      darkLeather,
      1,
    ),
    add(band({ y: -0.35, rx: 0.097, rz: 0.095 }, { height: 0.032 }), trim, 1),
    add(band({ y: -0.535, rx: 0.074, rz: 0.072 }, { height: 0.026 }), trim, 1),
    add(band(strap, { height: 0.03, tilt: [0.42, 0.3] }), darkLeather, 1),
    add(band(strap, { height: 0.03, tilt: [-0.42, -0.3] }), trim, 1),
  ];
}
export function arms(look: Look) {
  const { shirt, shirtShade, skin } = PALETTE;
  return SIDES.flatMap(([name, side]) => {
    const shoulder = {
      origin: [side * SHOULDER_X[look], 1.54, 0] as Vector3Tuple,
      girth: ARM_GIRTH[look],
    };
    const upper = piecesOf(`arm${name}`, shoulder);
    const lower = piecesOf(`forearm${name}`, shoulder);
    const hand = piecesOf(`hand${name}`, shoulder);
    return [
      upper(
        loft(
          rings(
            [0.05, 0.05, 0.062],
            [0.005, 0.085, 0.096],
            [-0.09, 0.099, 0.106],
            [-0.17, 0.096, 0.1],
            [-0.25, 0.098, 0.1],
          ),
          { rough: 0.05 },
        ),
        shirt,
      ),
      // Two folds of the rolled sleeve.
      upper(
        loft(
          rings(
            [-0.195, 0.1, 0.102],
            [-0.215, 0.118, 0.12],
            [-0.26, 0.117, 0.119],
          ),
          { rough: 0.04 },
        ),
        shirt,
      ),
      upper(
        loft(
          rings(
            [-0.25, 0.114, 0.116],
            [-0.285, 0.119, 0.121],
            [-0.305, 0.1, 0.102],
          ),
        ),
        shirtShade,
      ),
      // The upper end hides in the sleeve, also while the elbow is bent.
      lower(
        loft(
          rings(
            [-0.215, 0.066, 0.066],
            [-0.32, 0.08, 0.078],
            [-0.48, 0.058, 0.056],
            [-0.565, 0.046, 0.05],
          ),
        ),
        skin,
      ),
      ...bracer(lower),
      hand(
        loft(
          rings(
            [-0.545, 0.04, 0.046],
            [-0.59, 0.045, 0.062],
            [-0.65, 0.036, 0.064],
          ),
          { sides: 6 },
        ).translate(side * 0.012, 0, 0),
        skin,
      ),
      ...thumb(side).map((shape) => hand(shape, skin)),
      ...fingers(side).map((shape) =>
        piecesOf(`fingers${name}`, shoulder)(shape, skin),
      ),
    ];
  });
}
/** The palm looks to the body and the thumb to the front. */
const thumb = (side: Side) => [
  bar([side * 0.005, -0.585, 0.05], [-side * 0.014, -0.625, 0.088], {
    width: 0.034,
    depth: 0.034,
  }),
  bar([-side * 0.012, -0.62, 0.084], [-side * 0.03, -0.66, 0.09], {
    width: 0.029,
    depth: 0.029,
  }),
];
/** Four fingers with two parts each. The bone of the fingers closes them. */
const fingers = (side: Side) =>
  [0, 1, 2, 3].flatMap((i) => {
    const z = 0.047 - i * 0.031;
    const length = i === 3 ? 0.8 : 1;
    const middle: Vector3Tuple = [side * 0.012, -0.645 - 0.045 * length, z];
    const look = {
      width: 0.034,
      depth: 0.028,
      facing: [side, 0, 0] as Vector3Tuple,
    };
    return [
      bar([side * 0.015, -0.635, z], middle, look),
      bar(
        [middle[0], middle[1] + 0.006, z],
        [-side * 0.016, -0.645 - 0.088 * length, z],
        { ...look, width: 0.031 },
      ),
    ];
  });
function legs(look: Look) {
  const { trousers, seam, leather, trim, sole } = PALETTE;
  return SIDES.flatMap(([name, side]) => {
    const hip = {
      origin: [side * 0.14, 1.02, 0] as Vector3Tuple,
      girth: LEG_GIRTH[look],
    };
    const thigh = piecesOf(`thigh${name}`, hip);
    const shin = piecesOf(`shin${name}`, hip);
    const foot = piecesOf(`foot${name}`, hip);
    const wrap = { y: -0.755, rx: 0.106, rz: 0.114 };
    return [
      thigh(
        loft(
          rings(
            [0, 0.098, 0.13],
            [-0.1, 0.12, 0.142],
            [-0.26, 0.117, 0.13],
            [-0.37, 0.108, 0.122],
            [-0.45, 0.138, 0.15],
            [-0.52, 0.1, 0.11],
          ),
          { rough: 0.04 },
        ),
        trousers,
      ),
      thigh(
        bar([side * 0.122, -0.03, 0.03], [side * 0.112, -0.38, 0.02], {
          ...thin(0.014),
          facing: [side, 0, 0],
        }),
        seam,
      ),
      thigh(
        bar(
          [side * 0.02, -0.01, 0.136],
          [side * 0.09, -0.1, 0.13],
          thin(0.014),
        ),
        seam,
      ),
      // Trousers bulge over the boot.
      shin(
        loft(
          rings(
            [-0.44, 0.1, 0.105],
            [-0.51, 0.142, 0.152],
            [-0.58, 0.112, 0.12],
          ),
          { rough: 0.05 },
        ),
        trousers,
      ),
      shin(
        loft(
          rings(
            [-0.555, 0.138, 0.146],
            [-0.655, 0.118, 0.126],
            [-0.665, 0.1, 0.11],
          ),
        ),
        leather,
        1,
      ),
      shin(
        band({ y: -0.56, rx: 0.144, rz: 0.152 }, { height: 0.022 }),
        trim,
        1,
      ),
      shin(
        loft(
          rings([-0.64, 0.1, 0.11], [-0.78, 0.092, 0.1], [-0.9, 0.1, 0.108]),
        ),
        leather,
        1,
      ),
      shin(band(wrap, { height: 0.034, tilt: [0.4, 0.28] }), leather, 1),
      shin(band(wrap, { height: 0.034, tilt: [-0.4, -0.28] }), trim, 1),
      shin(band({ y: -0.86, rx: 0.114, rz: 0.122 }, { height: 0.05 }), trim, 1),
      // The upper of the shoe lies along Z: its height is the depth of the rings.
      foot(
        loft(
          rings(
            [-0.108, 0.07, 0.055, 0.945],
            [-0.08, 0.095, 0.08, 0.925],
            [0.03, 0.1, 0.085, 0.915],
            [0.12, 0.106, 0.06, 0.94],
            [0.195, 0.095, 0.045, 0.955],
            [0.228, 0.065, 0.03, 0.968],
          ),
          { boxy: 0.7 },
        ).rotateX(Math.PI / 2),
        leather,
        1,
      ),
      foot(
        loft(rings([-1.02, 0.11, 0.175, 0.06], [-0.985, 0.112, 0.175, 0.06]), {
          sides: 10,
          boxy: 0.6,
        }),
        sole,
        0.5,
      ),
      foot(
        bar([-0.1, -0.9, 0.112], [0.1, -0.9, 0.112], {
          width: 0.03,
          depth: 0.03,
          facing: [0, 1, 0.6],
        }),
        trim,
        1,
      ),
    ];
  });
}
/** A rectangular metal frame that looks to the front. */
const buckleFrame = (width: number, height: number, bold: number) =>
  [-1, 1].flatMap((end) => [
    box(width, bold, 0.02).translate(0, (end * (height - bold)) / 2, 0),
    box(bold, height, 0.02).translate((end * (width - bold)) / 2, 0, 0),
  ]);
function buckles(look: Look) {
  const { metal } = PALETTE;
  const belt = piecesOf("hips", { origin: WAIST });
  return [
    ...[...buckleFrame(0.12, 0.112, 0.02), box(0.06, 0.014, 0.02)].map(
      (shape) => belt(shape.translate(0, 0.005, 0.18), metal),
    ),
    ...SIDES.flatMap(([name, side]) => {
      const boot = piecesOf(`shin${name}`, {
        origin: [side * 0.14, 1.02, 0],
        girth: LEG_GIRTH[look],
      });
      return [
        { y: -0.61, x: 0.115, z: 0.095 },
        { y: -0.86, x: 0.098, z: 0.083 },
      ].flatMap(({ x, y, z }) =>
        buckleFrame(0.062, 0.066, 0.014).map((shape) =>
          boot(shape.rotateY(side * 0.85).translate(side * x, y, z), metal),
        ),
      );
    }),
  ];
}
const joined = (pieces: Piece[]) =>
  mergeBlocks(
    pieces.map(({ joint, ...block }) => ({
      ...block,
      bone: JOINT_NAMES.indexOf(joint),
    })),
  ).scale(MODEL_SCALE, MODEL_SCALE, MODEL_SCALE);
export const bodyGeometry = (look: Look, vest: string) =>
  joined([
    ...torso(FIGURES[look], vest),
    ...waist(FIGURES[look]),
    ...headOf(look),
    ...arms(look),
    ...legs(look),
  ]);
export const buckleGeometry = (look: Look) => joined(buckles(look));
