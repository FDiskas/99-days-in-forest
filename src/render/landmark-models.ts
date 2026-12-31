import * as THREE from "three";
import { rng } from "../domain/math";
import type { LandmarkKind } from "../domain/types";
import { createAntlers, createSkullMask } from "./actors/skull-mask";
import { board, pole } from "./structures/timber";
import { rockGeometry } from "./terrain";
export type Surface =
  | "logs"
  | "wood"
  | "stone"
  | "rust"
  | "paint"
  | "hide"
  | "dark"
  | "steel"
  | "lamp";
/** Shapes by their surface. Coordinates are metres: +X is across, +Z is the front. */
export type Shapes = { surface: Surface; geometry: THREE.BufferGeometry }[];
type Point = THREE.Vector3Tuple;
const QUARTER = Math.PI / 2;
/** Everything goes on below the ground, so that no slope shows its lower edge. */
const BURIED = 0.9;
const on = (surface: Surface, ...geometries: THREE.BufferGeometry[]): Shapes =>
  geometries.map((geometry) => ({ surface, geometry }));
/** A stick between two points. */
function stick(from: Point, to: Point, radius: number) {
  const start = new THREE.Vector3(...from);
  const way = new THREE.Vector3(...to).sub(start);
  const turn = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    way.clone().normalize(),
  );
  return pole([radius, way.length()], { at: [0, 0, 0] })
    .applyQuaternion(turn)
    .translate(...start.addScaledVector(way, 0.5).toArray());
}
function rock(size: Point, at: Point, turn = 0) {
  return rockGeometry(1, 3)
    .scale(...size)
    .rotateY(turn)
    .translate(...at);
}
/** A sheet with two sides between corners, for roofs and tents. */
function sheet(corners: [Point, Point, Point, Point], cells = 4) {
  const geometry = new THREE.PlaneGeometry(1, 1, cells, cells).toNonIndexed();
  const position = geometry.getAttribute("position");
  const [a, b, c, d] = corners.map((corner) => new THREE.Vector3(...corner));
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) + 0.5,
      v = position.getY(i) + 0.5;
    const low = a!.clone().lerp(b!, u);
    const high = d!.clone().lerp(c!, u);
    point.copy(low).lerp(high, v);
    // Hides hang a little between their poles.
    point.y -= Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.07;
    position.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}
function campfire(at: Point): Shapes {
  const [x, y, z] = at;
  const stones = Array.from({ length: 9 }, (_, i) => {
    const angle = (i / 9) * Math.PI * 2;
    const place: Point = [
      x + Math.sin(angle) * 0.62,
      y + 0.06,
      z + Math.cos(angle) * 0.62,
    ];
    return rock([0.17, 0.13, 0.15], place, i);
  });
  const logs = [0, 1, 2].map((i) =>
    pole([0.06, 0.95], {
      at: [x, y + 0.1 + i * 0.05, z],
      turn: [0, i * 1.05, QUARTER],
    }),
  );
  return [...on("stone", ...stones), ...on("dark", ...logs)];
}
function cabin(): Shapes {
  const [width, depth] = [4.6, 3.4];
  const radius = 0.14;
  const rows = 9;
  const walls = Array.from({ length: rows + 3 }, (_, row) => {
    const y = (row - 3) * radius * 1.86 + radius;
    const lift = y + radius * 0.93;
    return [
      ...[-1, 1].map((side) =>
        pole([radius, width + 0.5], {
          at: [0, y, side * (depth / 2 - radius)],
          turn: [0, 0, QUARTER],
        }),
      ),
      ...[-1, 1].map((side) =>
        pole([radius, depth + 0.5], {
          at: [side * (width / 2 - radius), lift, 0],
          turn: [QUARTER, 0, 0],
        }),
      ),
    ];
  }).flat();
  const eaves = rows * radius * 1.86 + 0.15;
  const ridge = eaves + 1.25;
  const run = depth / 2 + 0.45;
  const slope = Math.atan2(ridge - eaves, run);
  const length = Math.hypot(run, ridge - eaves);
  const planks = 15;
  const plankWidth = (width + 0.8) / planks;
  const roof = [-1, 1].flatMap((side) =>
    Array.from({ length: planks }, (_, i) =>
      board({
        size: [plankWidth - 0.015, 0.05, length + 0.1 + 0.1 * Math.sin(i * 5)],
        at: [
          (i + 0.5) * plankWidth - (width + 0.8) / 2,
          (eaves + ridge) / 2 + 0.03 * Math.sin(i * 7 + side),
          (side * run) / 2,
        ],
        turn: [side * slope, 0, 0],
      }),
    ),
  );
  const gables = [-1, 1].flatMap((side) =>
    Array.from({ length: 11 }, (_, i) => {
      const z = ((i + 0.5) / 11 - 0.5) * (depth - 0.1);
      const height = (ridge - eaves) * (1 - Math.abs(z) / run) - 0.06;
      return board({
        size: [0.05, height, (depth - 0.1) / 11 - 0.01],
        at: [side * (width / 2 - 0.12), eaves + height / 2 - 0.05, z],
      });
    }),
  );
  const door = Array.from({ length: 5 }, (_, i) =>
    board({
      size: [0.19, 1.85, 0.05],
      at: [(i - 2) * 0.2, 0.92, depth / 2 + 0.06],
    }),
  );
  const frame = [
    board({ size: [0.12, 2, 0.14], at: [-0.57, 0.98, depth / 2 + 0.05] }),
    board({ size: [0.12, 2, 0.14], at: [0.57, 0.98, depth / 2 + 0.05] }),
    board({ size: [1.3, 0.14, 0.16], at: [0, 2.02, depth / 2 + 0.05] }),
    board({ size: [0.72, 0.09, 0.12], at: [-1.45, 1.78, depth / 2 + 0.05] }),
    board({ size: [0.72, 0.09, 0.12], at: [-1.45, 1.14, depth / 2 + 0.05] }),
    board({ size: [0.05, 0.6, 0.08], at: [-1.45, 1.46, depth / 2 + 0.05] }),
  ];
  const holes = [
    board({ size: [0.62, 0.58, 0.1], at: [-1.45, 1.46, depth / 2 - 0.02] }),
    board({ size: [1.05, 1.95, 0.1], at: [0, 0.95, depth / 2 - 0.02] }),
  ];
  const chimney = [0, 1, 2, 3, 4, 5].map((i) =>
    rock(
      [0.36, 0.3, 0.36],
      [width / 2 - 0.8, eaves + 0.1 + i * 0.32, -0.75],
      i * 1.3,
    ),
  );
  return [
    ...on("logs", ...walls),
    ...on("wood", ...roof, ...gables, ...door, ...frame),
    ...on("dark", ...holes),
    ...on("stone", ...chimney),
  ];
}
function wheel([x, y, z]: Point, isLying = false): Shapes {
  const turn: Point = isLying ? [0.12, 0, 0.1] : [0, 0, QUARTER];
  return [
    ...on("dark", pole([0.42, 0.26], { at: [x, y, z], turn })),
    ...on("steel", pole([0.2, 0.28], { at: [x, y, z], turn })),
  ];
}
function wreck(): Shapes {
  const body = [
    board({ size: [1.9, 0.16, 5.2], at: [0, 0.62, 0] }),
    // Bonnet, cab and its roof.
    board({ size: [1.6, 0.62, 1.25], at: [0, 1, 2.02] }),
    board({ size: [1.86, 0.7, 1.25], at: [0, 1.02, 0.8] }),
    board({ size: [1.72, 0.08, 1.12], at: [0, 1.92, 0.72] }),
    ...[-1, 1].flatMap((side) => [
      board({ size: [0.1, 0.6, 0.1], at: [side * 0.82, 1.62, 0.24] }),
      board({
        size: [0.08, 0.64, 0.08],
        at: [side * 0.82, 1.62, 1.3],
        turn: [-0.22, 0, 0],
      }),
      // Mudguards.
      board({ size: [0.36, 0.1, 1.1], at: [side * 0.92, 0.96, 2] }),
      board({ size: [0.3, 0.1, 1.05], at: [side * 0.95, 0.94, -1.75] }),
    ]),
    board({ size: [1.86, 0.12, 0.1], at: [0, 0.62, 2.72] }),
  ];
  const bed = [
    ...Array.from({ length: 8 }, (_, i) =>
      board({ size: [0.22, 0.05, 2.7], at: [(i - 3.5) * 0.235, 0.74, -1.28] }),
    ),
    ...[-1, 1].flatMap((side) =>
      [0.95, 1.2, 1.45].map((y, i) =>
        board({
          size: [0.05, 0.2, 2.7 - (side > 0 && i === 2 ? 1 : 0)],
          at: [side * 0.96, y, -1.28],
        }),
      ),
    ),
    board({ size: [1.9, 0.6, 0.05], at: [0, 1.08, 0.08] }),
    board({
      size: [1.86, 0.5, 0.05],
      at: [0, 0.5, -2.85],
      turn: [0.5, 0, 0],
    }),
  ];
  const windows = [
    board({ size: [1.5, 0.5, 0.96], at: [0, 1.62, 0.76] }),
    board({ size: [1.1, 0.36, 0.05], at: [0, 1.02, 2.65] }),
  ];
  const lamps = [-0.62, 0.62].map((x) =>
    pole([0.13, 0.1], { at: [x, 1.05, 2.68], turn: [QUARTER, 0, 0] }),
  );
  return [
    ...on("rust", ...body),
    ...on("wood", ...bed),
    ...on("dark", ...windows),
    ...on("steel", ...lamps),
    ...wheel([-0.95, 0.4, 2]),
    ...wheel([0.95, 0.4, 2]),
    ...wheel([-0.95, 0.36, -1.75]),
    ...wheel([2.6, 0.14, -2.4], true),
  ];
}
function stones(): Shapes {
  const random = rng(911);
  const ring = Array.from({ length: 8 }, (_, i) => {
    const angle = ((i + 1) * Math.PI * 2) / 9;
    const height = 1.25 + random() * 0.45;
    return rock(
      [0.56, height, 0.42],
      [Math.sin(angle) * 5, height * 0.72, Math.cos(angle) * 5],
      angle + (random() - 0.5) * 0.5,
    );
  });
  const altar = [
    rock([1.35, 0.3, 0.85], [0, 0.12, -1.5]),
    rock([0.35, 0.24, 0.3], [1.9, 0.05, -1.9], 1),
  ];
  return [...on("stone", ...ring, ...altar), ...campfire([0, 0, 1.9])];
}
/** A tent of hides over a ridge between two pairs of poles. */
function tent(x: number, z: number): Shapes {
  const [half, deep, top] = [1.3, 1.5, 1.75];
  const poles = [-1, 1].flatMap((end) =>
    [-1, 1].map((side) =>
      stick(
        [x + side * (half + 0.08), -0.3, z + end * deep],
        [x - side * 0.2, top + 0.32, z + end * deep],
        0.045,
      ),
    ),
  );
  const ridge = stick(
    [x, top, z - deep - 0.2],
    [x, top, z + deep + 0.2],
    0.045,
  );
  const walls = [-1, 1].map((side) =>
    sheet([
      [x + side * half, -0.15, z - deep],
      [x + side * half, -0.15, z + deep],
      [x, top, z + deep + 0.08],
      [x, top, z - deep - 0.08],
    ]),
  );
  const back = sheet([
    [x - half, -0.15, z - deep + 0.05],
    [x + half, -0.15, z - deep + 0.05],
    [x + 0.02, top, z - deep + 0.05],
    [x - 0.02, top, z - deep + 0.05],
  ]);
  return [...on("logs", ...poles, ridge), ...on("hide", ...walls, back)];
}
function camp(): Shapes {
  const totems = [-1.7, 1.7].map((x) =>
    stick([x, -0.5, 3.9], [x, 2.2, 3.95], 0.06),
  );
  const seats = [
    pole([0.17, 1.5], { at: [-1.2, 0.15, 1.7], turn: [0, 0.9, QUARTER] }),
    pole([0.17, 1.3], { at: [1.35, 0.15, 1.5], turn: [0, -0.8, QUARTER] }),
  ];
  return [
    ...tent(-3.3, -0.6),
    ...tent(3.3, -0.6),
    ...on("logs", ...totems, ...seats),
    ...campfire([0, 0, 0.9]),
  ];
}
function cave(): Shapes {
  const hill = [
    rock([3.5, 3.1, 2.4], [0, 0.35, -2.4]),
    rock([1.9, 2.1, 1.7], [-2.6, 0.3, -1.6], 0.7),
    rock([1.8, 2.3, 1.7], [2.5, 0.2, -1.9], 2.1),
    rock([1, 1.9, 1.35], [-2.35, 0.3, 1.2], 1.4),
    rock([1.05, 1.7, 1.4], [2.35, 0.3, 1.2], 2.6),
    rock([1.5, 0.75, 1], [0, 2.5, -0.5], 0.3),
    rock([0.5, 0.35, 0.4], [-3.9, 0.05, 2.6], 0.4),
    rock([0.35, 0.3, 0.3], [3.8, 0.05, 2.7], 1.9),
  ];
  const mouth = new THREE.SphereGeometry(1, 24, 16)
    .scale(1.25, 1.55, 0.75)
    .translate(0, 0.45, -0.3);
  return [...on("stone", ...hill), ...on("dark", mouth)];
}
function plane(): Shapes {
  const ring = 20;
  const fuselage = new THREE.CylinderGeometry(0.93, 0.93, 4.6, ring, 4)
    .rotateX(QUARTER)
    .translate(0, 0.72, 1);
  const tail = new THREE.CylinderGeometry(0.93, 0.36, 3, ring, 4)
    .rotateX(QUARTER)
    .translate(0, 0.72, -2.8);
  const nose = new THREE.SphereGeometry(0.93, ring, 12)
    .scale(1, 1, 0.75)
    .translate(0, 0.72, 3.3);
  const fin = board({
    size: [0.1, 1.5, 1],
    at: [0, 1.85, -3.85],
    turn: [-0.35, 0, 0],
  });
  const stabilisers = [-1, 1].map((side) =>
    board({
      size: [1.5, 0.08, 0.75],
      at: [side * 0.95, 0.95, -3.85],
      turn: [0, side * 0.2, 0],
    }),
  );
  const wing = board({
    size: [4.9, 0.17, 1.45],
    at: [-3.1, 0.72, 0.5],
    turn: [0, 0, 0.13],
  });
  const lostWing = board({
    size: [3.6, 0.17, 1.4],
    at: [4.6, 0.12, -2.6],
    turn: [0.06, 0.7, 0.05],
  });
  const stripes = [
    new THREE.CylinderGeometry(0.945, 0.945, 0.32, ring)
      .rotateX(QUARTER)
      .translate(0, 0.72, -0.9),
    board({
      size: [0.5, 0.19, 1.47],
      at: [-4.9, 0.49, 0.5],
      turn: [0, 0, 0.13],
    }),
    board({ size: [0.12, 0.42, 0.9], at: [0, 2.3, -4], turn: [-0.35, 0, 0] }),
  ];
  const glass = [
    new THREE.SphereGeometry(0.72, 16, 10)
      .scale(0.9, 0.75, 1.25)
      .translate(0, 1.35, 2.1),
    ...[-0.2, 0.55].flatMap((z) =>
      [-1, 1].map((side) =>
        board({ size: [0.06, 0.32, 0.4], at: [side * 0.9, 1, z] }),
      ),
    ),
    // The torn open wall.
    board({ size: [0.05, 0.8, 0.9], at: [0.915, 0.7, 1.4] }),
  ];
  const engine = [
    pole([0.22, 0.4], { at: [0, 0.72, 4.05], turn: [QUARTER, 0, 0] }),
    board({
      size: [0.18, 1.5, 0.05],
      at: [0.3, 1.25, 4.2],
      turn: [0.1, 0, -0.5],
    }),
    board({
      size: [0.18, 1, 0.05],
      at: [-0.32, 0.35, 4.35],
      turn: [0.7, 0, -0.5],
    }),
  ];
  return [
    ...on("paint", fuselage, tail, nose, fin, ...stabilisers, wing, lostWing),
    ...on("rust", ...stripes),
    ...on("dark", ...glass),
    ...on("steel", ...engine),
  ];
}
const MAST_HEIGHT = 17;
const MAST_LEVELS = 9;
function mast(): Shapes {
  const halfAt = (y: number) => 0.85 - (y / MAST_HEIGHT) * 0.62;
  const corner = (index: number, y: number): Point => {
    const half = halfAt(y);
    const [x, z] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ][index % 4]!;
    return [x! * half, y, z! * half];
  };
  const step = MAST_HEIGHT / MAST_LEVELS;
  const lattice = [0, 1, 2, 3].flatMap((i) => [
    stick(corner(i, -BURIED), corner(i, MAST_HEIGHT), 0.055),
    ...Array.from({ length: MAST_LEVELS }, (_, level) => {
      const [low, high] = [level * step, (level + 1) * step];
      const isEven = (level + i) % 2 === 0;
      return [
        stick(corner(i, high), corner(i + 1, high), 0.025),
        isEven
          ? stick(corner(i, low), corner(i + 1, high), 0.025)
          : stick(corner(i + 1, low), corner(i, high), 0.025),
      ];
    }).flat(),
  ]);
  const top = stick([0, MAST_HEIGHT, 0], [0, MAST_HEIGHT + 2.2, 0], 0.04);
  const dish = new THREE.SphereGeometry(0.75, 20, 8, 0, Math.PI * 2, 0, 0.95)
    .rotateX(-QUARTER)
    .translate(0, MAST_HEIGHT - 2.4, 1);
  const hut = [
    ...Array.from({ length: 11 }, (_, i) =>
      [-1, 1].map((side) =>
        board({
          size: [0.19, 3, 0.05],
          at: [3.3 + (i - 5) * 0.2, 0.65, side * 1.08],
        }),
      ),
    ).flat(),
    ...Array.from({ length: 11 }, (_, i) =>
      [-1, 1].map((side) =>
        board({
          size: [0.05, 3, 0.19],
          at: [3.3 + side * 1.08, 0.65, (i - 5) * 0.2],
        }),
      ),
    ).flat(),
  ];
  const roof = board({
    size: [2.6, 0.08, 2.6],
    at: [3.3, 2.26, 0],
    turn: [0.09, 0, 0],
  });
  const door = board({ size: [0.85, 1.8, 0.08], at: [3.3, 0.88, 1.1] });
  const cable = stick([0.6, 3.2, 0.2], [2.4, 2.2, 0], 0.02);
  const lamp = new THREE.SphereGeometry(0.2, 12, 8).translate(
    0,
    MAST_HEIGHT + 2.3,
    0,
  );
  return [
    ...on("rust", ...lattice, top, roof),
    ...on("steel", dish),
    ...on("wood", ...hut),
    ...on("dark", door, cable),
    ...on("lamp", lamp),
  ];
}
const BUILDERS: Record<LandmarkKind, () => Shapes> = {
  cabin,
  wreck,
  stones,
  camp,
  cave,
  plane,
  mast,
};
export const shapesOf = (kind: LandmarkKind) => BUILDERS[kind]();
/** Skulls on the poles in front of the camp warn everybody who comes. */
export function trophiesOf(kind: LandmarkKind) {
  if (kind !== "camp") return [];
  return [-1.7, 1.7].map((x) => {
    const trophy = new THREE.Group();
    trophy.add(createSkullMask(), createAntlers());
    trophy.scale.setScalar(1.7);
    trophy.position.set(x, 2, 3.95);
    return trophy;
  });
}
