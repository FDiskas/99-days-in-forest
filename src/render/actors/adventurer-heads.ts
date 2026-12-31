import type { BufferGeometry, Vector3Tuple } from "three";
import type { Look } from "../../domain/types";
import { BRAID } from "./adventurer-skeleton";
import { band, bar, box, loft, tuft } from "./block-mesh";
import {
  PALETTE,
  piecesOf,
  rings,
  SIDES,
  thin,
  type Piece,
} from "./body-pieces";
const HEAD = { origin: [0, 1.62, 0] as Vector3Tuple };
function manFace() {
  const { skin, skinShade, hair, eyeWhite, iris, eyeDark } = PALETTE;
  const head = piecesOf("head", HEAD);
  return [
    head(
      loft(rings([-0.07, 0.1, 0.09, -0.01], [0.1, 0.082, 0.08, -0.01])),
      skin,
    ),
    head(
      loft(
        rings(
          [0.045, 0.07, 0.06, 0.07],
          [0.085, 0.118, 0.12, 0.035],
          [0.16, 0.155, 0.155, 0.01],
          [0.27, 0.17, 0.165],
          [0.37, 0.165, 0.16],
          [0.44, 0.11, 0.11],
        ),
        { sides: 12, boxy: 0.72 },
      ),
      skin,
    ),
    // Nose.
    head(
      loft(rings([0.165, 0.024, 0.028, 0.17], [0.235, 0.012, 0.012, 0.163]), {
        sides: 4,
      }),
      skin,
    ),
    head(
      bar([-0.04, 0.125, 0.166], [0.025, 0.121, 0.168], thin(0.01)),
      eyeDark,
    ),
    head(bar([0.023, 0.121, 0.168], [0.05, 0.133, 0.163], thin(0.01)), eyeDark),
    // Goatee.
    head(box(0.034, 0.02, 0.02).translate(0, 0.1, 0.156), hair),
    head(
      loft(rings([0.036, 0.022, 0.018, 0.118], [0.082, 0.052, 0.024, 0.136]), {
        sides: 6,
      }),
      hair,
    ),
    ...SIDES.flatMap(([, side]) => {
      const x = side * 0.078;
      // The face curves back, so the outer half of each eye does too.
      const eye = (shape: BufferGeometry, color: string) =>
        head(shape.rotateY(side * 0.2).translate(x, 0.232, 0.156), color);
      return [
        eye(box(0.064, 0.052, 0.018), eyeWhite),
        eye(
          box(0.038, 0.051, 0.018).translate(-side * 0.008, -0.001, 0.003),
          iris,
        ),
        eye(
          box(0.021, 0.032, 0.018).translate(-side * 0.008, -0.002, 0.006),
          eyeDark,
        ),
        eye(
          box(0.012, 0.014, 0.02).translate(-side * 0.008 + 0.01, 0.014, 0.008),
          eyeWhite,
        ),
        eye(
          bar([-side * 0.036, 0.021, 0.008], [side * 0.037, 0.031, 0.004], {
            width: 0.014,
            depth: 0.022,
          }),
          eyeDark,
        ),
        eye(
          bar([-side * 0.05, 0.05, 0.014], [side * 0.05, 0.086, 0.004], {
            width: 0.03,
            depth: 0.026,
          }),
          hair,
        ),
        head(
          loft(
            rings(
              [-0.055, 0.016, 0.022],
              [0, 0.026, 0.042],
              [0.05, 0.02, 0.036],
            ),
            { sides: 6 },
          )
            .rotateZ(-side * 0.18)
            .translate(side * 0.182, 0.22, -0.01),
          skin,
        ),
        head(
          box(0.012, 0.055, 0.036).translate(side * 0.204, 0.222, 0),
          skinShade,
        ),
      ];
    }),
  ];
}
/** Locks grow in rows around the skull: angle 0 is the front. */
type HairRow = {
  count: number;
  /** Angles of the first and the last lock. */
  span: [number, number];
  root: { y: number; radius: number };
  tip: { y: number; radius: number };
  width: number;
};
const HAIR_ROWS: HairRow[] = [
  // Crown.
  {
    count: 7,
    span: [0.2, 5.6],
    root: { y: 0.45, radius: 0.04 },
    tip: { y: 0.49, radius: 0.185 },
    width: 0.1,
  },
  // Upper ring, all around.
  {
    count: 9,
    span: [0, 5.6],
    root: { y: 0.42, radius: 0.12 },
    tip: { y: 0.42, radius: 0.236 },
    width: 0.1,
  },
  // Sides and back, above the ears.
  {
    count: 9,
    span: [1.15, 5.13],
    root: { y: 0.36, radius: 0.15 },
    tip: { y: 0.265, radius: 0.215 },
    width: 0.088,
  },
  // Back of the head down to the neck.
  {
    count: 7,
    span: [1.95, 4.33],
    root: { y: 0.25, radius: 0.145 },
    tip: { y: 0.09, radius: 0.185 },
    width: 0.07,
  },
  // Fringe.
  {
    count: 5,
    span: [-0.8, 0.8],
    root: { y: 0.43, radius: 0.13 },
    tip: { y: 0.33, radius: 0.2 },
    width: 0.066,
  },
];
/** Neighbouring locks lean and end differently. */
const UNEVEN = { sweep: 0.3, height: 0.03 };
function manHair() {
  const head = piecesOf("head", HEAD);
  const locks = HAIR_ROWS.flatMap(({ count, span, root, tip, width }, row) =>
    Array.from({ length: count }, (_, i) => {
      const angle = span[0] + ((span[1] - span[0]) * i) / (count - 1);
      const odd = (i + row) % 2 ? 1 : -1;
      const at = (
        { y, radius }: HairRow["root"],
        turn: number,
      ): Vector3Tuple => [Math.sin(turn) * radius, y, Math.cos(turn) * radius];
      const end = {
        y: tip.y + odd * UNEVEN.height,
        radius: tip.radius,
      };
      return head(
        tuft(
          at(root, angle),
          at(end, angle + UNEVEN.sweep * (0.6 + odd * 0.4)),
          {
            width: width * (1 + odd * 0.12),
            bend: -0.035,
            facing: [Math.sin(angle), 0.6, Math.cos(angle)],
          },
        ),
        PALETTE.hair,
      );
    }),
  );
  return [
    head(
      loft(
        rings(
          [0.345, 0.178, 0.172, -0.006],
          [0.42, 0.172, 0.168, -0.008],
          [0.48, 0.115, 0.115, -0.01],
        ),
        { sides: 10, rough: 0.03 },
      ),
      PALETTE.hair,
    ),
    head(
      loft(rings([0.12, 0.13, 0.05, -0.125], [0.36, 0.172, 0.085, -0.095]), {
        sides: 8,
      }),
      PALETTE.hair,
    ),
    // Whiskers in front of the ears.
    ...SIDES.map(([, side]) =>
      head(
        tuft([side * 0.165, 0.36, 0.07], [side * 0.168, 0.19, 0.075], {
          width: 0.036,
          bend: 0.01,
          facing: [side, 0, 0],
        }),
        PALETTE.hair,
      ),
    ),
    ...locks,
  ];
}
function womanFace() {
  const { skin, skinShade, braidedHair, lips, eyeWhite, iris, eyeDark } =
    PALETTE;
  const head = piecesOf("head", HEAD);
  return [
    head(
      loft(rings([-0.07, 0.078, 0.072, -0.01], [0.1, 0.066, 0.066, -0.01])),
      skin,
    ),
    head(
      loft(
        rings(
          [0.05, 0.048, 0.044, 0.08],
          [0.092, 0.098, 0.105, 0.042],
          [0.165, 0.142, 0.148, 0.012],
          [0.27, 0.16, 0.16],
          [0.37, 0.158, 0.156],
          [0.44, 0.105, 0.105],
        ),
        { sides: 12, boxy: 0.78 },
      ),
      skin,
    ),
    // Nose.
    head(
      loft(rings([0.168, 0.017, 0.02, 0.161], [0.225, 0.008, 0.01, 0.156]), {
        sides: 4,
      }),
      skin,
    ),
    // The upper lip has two halves, the lower one is shorter.
    ...SIDES.map(([, side]) =>
      head(
        bar([0, 0.13, 0.16], [side * 0.03, 0.128, 0.155], thin(0.011)),
        lips,
      ),
    ),
    head(bar([-0.02, 0.118, 0.157], [0.02, 0.118, 0.157], thin(0.012)), lips),
    ...SIDES.flatMap(([, side]) => {
      const x = side * 0.07;
      const eye = (shape: BufferGeometry, color: string) =>
        head(shape.rotateY(side * 0.24).translate(x, 0.228, 0.149), color);
      return [
        eye(box(0.062, 0.054, 0.018), eyeWhite),
        eye(
          box(0.04, 0.053, 0.018).translate(-side * 0.005, -0.001, 0.003),
          iris,
        ),
        eye(
          box(0.022, 0.034, 0.018).translate(-side * 0.005, -0.002, 0.006),
          eyeDark,
        ),
        eye(
          box(0.012, 0.014, 0.02).translate(-side * 0.005 + 0.01, 0.014, 0.008),
          eyeWhite,
        ),
        // Lashes that end in a point beside the eye.
        eye(
          bar([-side * 0.034, 0.024, 0.008], [side * 0.034, 0.032, 0.004], {
            width: 0.013,
            depth: 0.024,
          }),
          eyeDark,
        ),
        eye(
          bar([side * 0.03, 0.031, 0.004], [side * 0.05, 0.043, -0.006], {
            width: 0.01,
            depth: 0.018,
          }),
          eyeDark,
        ),
        eye(
          bar([-side * 0.036, 0.062, 0.012], [side * 0.046, 0.074, 0], {
            width: 0.016,
            depth: 0.02,
          }),
          braidedHair,
        ),
        head(
          loft(
            rings(
              [-0.045, 0.012, 0.018],
              [0, 0.02, 0.034],
              [0.042, 0.016, 0.028],
            ),
            { sides: 6 },
          )
            .rotateZ(-side * 0.16)
            .translate(side * 0.166, 0.21, -0.01),
          skin,
        ),
        head(
          box(0.01, 0.044, 0.028).translate(side * 0.183, 0.212, 0),
          skinShade,
        ),
      ];
    }),
  ];
}
type Lock = {
  root: Vector3Tuple;
  tip: Vector3Tuple;
  width: number;
  bend?: number;
  facing: Vector3Tuple;
};
/** The hair is parted above the left eye and combed to both sides. */
const COMBED_LOCKS: Lock[] = [
  {
    root: [0.05, 0.482, 0.06],
    tip: [-0.165, 0.27, 0.1],
    width: 0.085,
    bend: 0.045,
    facing: [-0.3, 0.6, 1],
  },
  {
    root: [0.055, 0.475, 0.09],
    tip: [-0.105, 0.33, 0.168],
    width: 0.07,
    bend: 0.03,
    facing: [-0.1, 0.6, 1],
  },
  {
    root: [0.03, 0.49, 0],
    tip: [-0.19, 0.3, 0.02],
    width: 0.095,
    bend: 0.04,
    facing: [-1, 0.7, 0.2],
  },
  {
    root: [0.06, 0.478, 0.08],
    tip: [0.165, 0.28, 0.098],
    width: 0.075,
    bend: 0.035,
    facing: [0.5, 0.6, 1],
  },
  {
    root: [0.05, 0.488, 0],
    tip: [0.188, 0.3, 0.015],
    width: 0.09,
    bend: 0.035,
    facing: [1, 0.7, 0.2],
  },
];
function womanHair() {
  const { braidedHair } = PALETTE;
  const head = piecesOf("head", HEAD);
  const lock = ({ root, tip, width, bend = 0, facing }: Lock) =>
    head(tuft(root, tip, { width, bend, facing }), braidedHair);
  return [
    head(
      loft(
        rings(
          [0.335, 0.174, 0.17, -0.01],
          [0.42, 0.17, 0.167, -0.012],
          [0.49, 0.112, 0.114, -0.012],
        ),
        { sides: 12, rough: 0.02 },
      ),
      braidedHair,
    ),
    // The hair on the back of the head runs together where the braid begins.
    head(
      loft(
        rings(
          [0.11, 0.062, 0.04, -0.135],
          [0.19, 0.14, 0.075, -0.108],
          [0.36, 0.172, 0.1, -0.078],
        ),
        { sides: 10, rough: 0.03 },
      ),
      braidedHair,
    ),
    ...COMBED_LOCKS.map(lock),
    ...SIDES.flatMap(([, side]) => [
      // From the temples over the ears to the back.
      lock({
        root: [side * 0.166, 0.36, 0.06],
        tip: [side * 0.12, 0.17, -0.13],
        width: 0.075,
        bend: 0.03,
        facing: [side, 0.2, 0],
      }),
      // A loose strand in front of each ear.
      lock({
        root: [side * 0.158, 0.36, 0.085],
        tip: [side * 0.136, 0.0, 0.1],
        width: 0.05,
        bend: -0.012,
        facing: [side, 0, 0.6],
      }),
    ]),
  ];
}
const BRAID_KNOTS = 9;
const KNOT_LENGTH = 0.056;
/** The braid gets thinner to its end. Its lower half hangs on a second bone. */
function braid() {
  const { braidedHair, trim } = PALETTE;
  const { root, middle, end } = BRAID;
  const upper = piecesOf("braid", { origin: root });
  const lower = piecesOf("braidEnd", { origin: root });
  const knots = Array.from({ length: BRAID_KNOTS }, (_, i) => {
    const share = i / (BRAID_KNOTS - 1);
    const add = root[1] + end.y * share > middle[1] ? upper : lower;
    const thickness = 0.066 - 0.026 * share;
    const side = i % 2 ? 1 : -1;
    return add(
      loft(
        rings(
          [-KNOT_LENGTH * 0.85, thickness * 0.35, thickness * 0.35],
          [-KNOT_LENGTH * 0.1, thickness, thickness * 0.8],
          [KNOT_LENGTH * 0.65, thickness * 0.4, thickness * 0.4],
        ),
        { sides: 6, boxy: 0.9 },
      )
        .rotateZ(side * 0.42)
        .translate(side * 0.011, end.y * share, end.z * share),
      braidedHair,
    );
  });
  const tie = { rx: 0.03, rz: 0.028, z: end.z };
  return [
    ...knots,
    lower(band({ ...tie, y: end.y - 0.045 }, { height: 0.034 }), trim, 0.6),
    lower(
      tuft([0, end.y - 0.05, end.z], [0, end.y - 0.15, end.z], {
        width: 0.034,
        bend: 0.01,
        facing: [0, 0, -1],
      }),
      braidedHair,
    ),
  ];
}
const HEADS: Record<Look, () => Piece[]> = {
  man: () => [...manFace(), ...manHair()],
  woman: () => [...womanFace(), ...womanHair(), ...braid()],
};
export const headOf = (look: Look) => HEADS[look]();
