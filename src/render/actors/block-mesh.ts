import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
type Point = THREE.Vector3Tuple;
/** A cross-section of a limb or a piece of clothes at one height. */
export type Ring = {
  y: number;
  rx: number;
  rz: number;
  x?: number;
  z?: number;
};
/** One hard-edged piece of a low-poly body. It moves with exactly one bone. */
export type Block = {
  shape: THREE.BufferGeometry;
  color: THREE.ColorRepresentation;
  bone?: number;
  /** 1 for old leather with rusty patches, 0 for a clean surface. */
  wear?: number;
};
/** Neighbouring faces differ a little in brightness, as if painted by hand. */
const FACE_SHADES = 0.09;
const { sin, cos, abs, sign, PI } = Math;
/** The same numbers always give the same value from 0 to 1. */
const scatter = (a: number, b: number) => {
  const value = sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
export const box = (...size: Point) => new THREE.BoxGeometry(...size);
function fromTriangles(corners: Point[]) {
  return new THREE.BufferGeometry().setAttribute(
    "position",
    new THREE.Float32BufferAttribute(corners.flat(), 3),
  );
}
const quad = (a: Point, b: Point, c: Point, d: Point) => [a, b, c, a, c, d];
/** Angle 0 is the front (+Z), a quarter turn is the left side of the body (+X). */
function onRing(
  { y, rx, rz, x = 0, z = 0 }: Ring,
  angle: number,
  boxy: number,
) {
  const curve = (value: number) => sign(value) * abs(value) ** boxy;
  return [x + rx * curve(sin(angle)), y, z + rz * curve(cos(angle))] as Point;
}
const upwards = (rings: Ring[]) =>
  rings[0]!.y < rings.at(-1)!.y ? rings : [...rings].reverse();
const pairs = <T>(items: T[]) =>
  items.slice(1).map((next, i) => [items[i]!, next] as const);
type LoftLook = {
  sides?: number;
  /** 1 is an ellipse, smaller values approach a rectangle. */
  boxy?: number;
  /** Moves corners by up to this share of the radius. */
  rough?: number;
};
/** A closed body through cross-sections, with visible flat faces. */
export function loft(
  sections: Ring[],
  { sides = 8, boxy = 0.8, rough = 0 }: LoftLook = {},
) {
  const rings = upwards(sections);
  const corners = rings.map((ring, i) =>
    Array.from({ length: sides + 1 }, (_, j) => {
      const size = 1 + (scatter(i + 1, (j % sides) + 1) - 0.5) * 2 * rough;
      const { rx, rz } = ring;
      return onRing(
        { ...ring, rx: rx * size, rz: rz * size },
        ((j + 0.5) / sides) * 2 * PI,
        boxy,
      );
    }),
  );
  const walls = pairs(corners).flatMap(([low, high]) =>
    pairs(low.map((point, j) => [point, high[j]!] as const)).flatMap(
      ([[a, d], [b, c]]) => quad(a, b, c, d),
    ),
  );
  const middle = ({ x = 0, y, z = 0 }: Ring): Point => [x, y, z];
  const caps = [
    ...pairs(corners[0]!).flatMap(([a, b]) => [b, a, middle(rings[0]!)]),
    ...pairs(corners.at(-1)!).flatMap(([a, b]) => [
      a,
      b,
      middle(rings.at(-1)!),
    ]),
  ];
  return fromTriangles([...walls, ...caps]);
}
/** Clothes that are open at the front. `gap` is half of the opening as an angle. */
export function openShell(
  sections: (Ring & { gap: number })[],
  { thickness, sides = 10, boxy = 0.8 }: LoftLook & { thickness: number },
) {
  const rings = upwards(sections) as typeof sections;
  const surface = (inset: number) =>
    rings.map((ring) =>
      Array.from({ length: sides + 1 }, (_, j) =>
        onRing(
          { ...ring, rx: ring.rx - inset, rz: ring.rz - inset },
          ring.gap + ((2 * PI - 2 * ring.gap) * j) / sides,
          boxy,
        ),
      ),
    );
  const outside = surface(0),
    inside = surface(thickness);
  const cells = pairs(rings).flatMap((_, i) =>
    Array.from({ length: sides }, (_, j) => {
      const corners = (side: Point[][]) =>
        [
          side[i]![j]!,
          side[i]![j + 1]!,
          side[i + 1]![j + 1]!,
          side[i + 1]![j]!,
        ] as const;
      const [a, b, c, d] = corners(inside);
      return [...quad(...corners(outside)), ...quad(b, a, d, c)];
    }).flat(),
  );
  const edges = pairs(rings).flatMap((_, i) => [
    ...quad(
      inside[i]![0]!,
      outside[i]![0]!,
      outside[i + 1]![0]!,
      inside[i + 1]![0]!,
    ),
    ...quad(
      outside[i]![sides]!,
      inside[i]![sides]!,
      inside[i + 1]![sides]!,
      outside[i + 1]![sides]!,
    ),
  ]);
  const last = rings.length - 1;
  const rims = Array.from({ length: sides }, (_, j) => [
    ...quad(
      inside[0]![j]!,
      inside[0]![j + 1]!,
      outside[0]![j + 1]!,
      outside[0]![j]!,
    ),
    ...quad(
      outside[last]![j]!,
      outside[last]![j + 1]!,
      inside[last]![j + 1]!,
      inside[last]![j]!,
    ),
  ]).flat();
  return fromTriangles([...cells, ...edges, ...rims]);
}
/** Turns +Y of a shape to a direction and its front (+Z) as far as possible to `facing`. */
function pointAlong(direction: THREE.Vector3, facing: THREE.Vector3) {
  const right = new THREE.Vector3().crossVectors(direction, facing).normalize();
  const front = new THREE.Vector3().crossVectors(right, direction);
  return new THREE.Matrix4().makeBasis(right, direction, front);
}
type BarLook = { width: number; depth: number; facing?: Point };
/** A flat strap, seam or finger between two points. Its wide side looks to `facing`. */
export function bar(
  from: Point,
  to: Point,
  { width, depth, facing = [0, 0, 1] }: BarLook,
) {
  const start = new THREE.Vector3(...from),
    end = new THREE.Vector3(...to);
  const turn = pointAlong(
    end.clone().sub(start).normalize(),
    new THREE.Vector3(...facing),
  );
  return box(width, start.distanceTo(end), depth).applyMatrix4(
    turn.setPosition(start.add(end).multiplyScalar(0.5)),
  );
}
type TuftLook = { width: number; bend: number; facing: Point };
/** A pointed lock of hair. Its tip bends towards `facing`. */
export function tuft(
  from: Point,
  to: Point,
  { width, bend, facing }: TuftLook,
) {
  const root = new THREE.Vector3(...from);
  const way = new THREE.Vector3(...to).sub(root);
  const length = way.length();
  return loft(
    [
      { y: 0, rx: width, rz: width * 0.6 },
      { y: length * 0.5, rx: width * 0.8, rz: width * 0.5, z: bend * 0.3 },
      { y: length, rx: width * 0.08, rz: width * 0.08, z: bend },
    ],
    { sides: 5, boxy: 1 },
  ).applyMatrix4(
    pointAlong(way.normalize(), new THREE.Vector3(...facing)).setPosition(root),
  );
}
type BandLook = { height: number; tilt?: [x: number, z: number] };
/** A strap around a limb. Two bands with opposite tilts cross each other. */
export function band(
  { y, rx, rz, x = 0, z = 0 }: Ring,
  { height, tilt = [0, 0] }: BandLook,
) {
  return loft([
    { y: -height / 2, rx, rz },
    { y: height / 2, rx, rz },
  ])
    .rotateX(tilt[0])
    .rotateZ(tilt[1])
    .translate(x, y, z);
}
function paint({ shape, color, bone = 0, wear = 0 }: Block) {
  const flat = shape.index ? shape.toNonIndexed() : shape;
  if (flat !== shape) shape.dispose();
  flat.deleteAttribute("uv");
  flat.computeVertexNormals();
  const position = flat.getAttribute("position");
  const { count } = position;
  const tint = new THREE.Color(color);
  const colors = Array.from({ length: count }, (_, i) => {
    const corner = i - (i % 3);
    const chance = scatter(
      position.getX(corner) * 7,
      position.getY(corner) * 5,
    );
    const shade = 1 + (chance - 0.5) * 2 * FACE_SHADES;
    return tint.toArray().map((channel) => channel * shade);
  });
  const fill = (values: number[]) =>
    Array.from({ length: count }, () => values).flat();
  return flat
    .setAttribute("color", new THREE.Float32BufferAttribute(colors.flat(), 3))
    .setAttribute("wear", new THREE.Float32BufferAttribute(fill([wear]), 1))
    .setAttribute(
      "skinIndex",
      new THREE.Uint16BufferAttribute(fill([bone, 0, 0, 0]), 4),
    )
    .setAttribute(
      "skinWeight",
      new THREE.Float32BufferAttribute(fill([1, 0, 0, 0]), 4),
    );
}
/** Joins the pieces, so that a whole body costs one draw call. */
export function mergeBlocks(blocks: Block[]) {
  const pieces = blocks.map(paint);
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return merged;
}
