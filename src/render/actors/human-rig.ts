import * as THREE from "three";
import { createBodyGeometry, type BodyPart } from "./body-mesh";
import { growFur } from "./fur";
import { forestMaterial } from "../materials";
const JOINTS = {
  hips: { parent: null, at: [0, 0.95, 0] },
  spine: { parent: "hips", at: [0, 1.1, -0.01] },
  chest: { parent: "spine", at: [0, 1.28, -0.01] },
  neck: { parent: "chest", at: [0, 1.5, -0.015] },
  head: { parent: "neck", at: [0, 1.6, 0.005] },
  armR: { parent: "chest", at: [-0.2, 1.44, -0.01] },
  forearmR: { parent: "armR", at: [-0.3, 1.17, -0.02] },
  handR: { parent: "forearmR", at: [-0.36, 0.93, 0.03] },
  armL: { parent: "chest", at: [0.2, 1.44, -0.01] },
  forearmL: { parent: "armL", at: [0.3, 1.17, -0.02] },
  handL: { parent: "forearmL", at: [0.36, 0.93, 0.03] },
  thighR: { parent: "hips", at: [-0.1, 0.92, 0] },
  shinR: { parent: "thighR", at: [-0.115, 0.5, 0.015] },
  footR: { parent: "shinR", at: [-0.125, 0.09, -0.02] },
  thighL: { parent: "hips", at: [0.1, 0.92, 0] },
  shinL: { parent: "thighL", at: [0.115, 0.5, 0.015] },
  footL: { parent: "shinL", at: [0.125, 0.09, -0.02] },
} as const satisfies Record<
  string,
  { parent: string | null; at: THREE.Vector3Tuple }
>;
export type JointName = keyof typeof JOINTS;
export type Joints = Record<JointName, THREE.Bone>;
const JOINT_NAMES = Object.keys(JOINTS) as JointName[];
export type Outfit = {
  skin: string;
  coat: string;
  sleeves: string;
  trousers: string;
  boots: string;
  /** Null for clothes without fur trim. */
  fur: string | null;
};
export const WILD_OUTFIT: Outfit = {
  skin: "#6e5341",
  coat: "#6a5540",
  sleeves: "#6e5341",
  trousers: "#54463a",
  boots: "#2a221c",
  fur: "#3b2f25",
};
export const PLAYER_OUTFIT: Outfit = {
  skin: "#a27a60",
  coat: "#465040",
  sleeves: "#465040",
  trousers: "#35393a",
  boots: "#231f1c",
  fur: null,
};
/** Fine enough for fingers, about 17 000 vertices. */
const BODY_VOLUME = {
  bounds: new THREE.Box3(
    new THREE.Vector3(-0.56, -0.04, -0.34),
    new THREE.Vector3(0.56, 1.92, 0.36),
  ),
  cell: 0.0135,
};
function bodyParts(outfit: Outfit): BodyPart[] {
  const color = (hex: string) => new THREE.Color(hex);
  const skin = color(outfit.skin),
    coat = color(outfit.coat),
    sleeves = color(outfit.sleeves),
    trousers = color(outfit.trousers),
    boots = color(outfit.boots);
  const part = (
    joint: JointName,
    shape: Omit<BodyPart, "bone" | "color">,
    tint: THREE.Color,
  ): BodyPart => ({ bone: JOINT_NAMES.indexOf(joint), color: tint, ...shape });
  const limbs = ([-1, 1] as const).flatMap((side) => {
    const on = (name: "arm" | "forearm" | "hand" | "thigh" | "shin" | "foot") =>
      (name + (side < 0 ? "R" : "L")) as JointName;
    const at = (x: number, y: number, z: number): THREE.Vector3Tuple => [
      side * x,
      y,
      z,
    ];
    const fingers = [0, 1, 2, 3].flatMap((i) => {
      const z = 0.075 - i * 0.021;
      return [
        part(
          on("hand"),
          {
            from: at(0.385, 0.865, z),
            to: at(0.392, 0.815, z + 0.004),
            radii: [0.0115, 0.01],
          },
          skin,
        ),
        part(
          on("hand"),
          {
            from: at(0.392, 0.815, z + 0.004),
            to: at(0.372, 0.785, z + 0.006),
            radii: [0.01, 0.0085],
          },
          skin,
        ),
      ];
    });
    return [
      part(
        on("arm"),
        {
          from: at(0.185, 1.435, -0.01),
          to: at(0.215, 1.38, -0.01),
          radii: [0.075, 0.066],
          roughness: 0.004,
        },
        coat,
      ),
      part(
        on("arm"),
        {
          from: at(0.21, 1.4, -0.01),
          to: at(0.297, 1.185, -0.02),
          radii: [0.06, 0.045],
          roughness: 0.003,
        },
        sleeves,
      ),
      part(
        on("forearm"),
        {
          from: at(0.3, 1.17, -0.02),
          to: at(0.325, 1.08, -0.002),
          radii: [0.044, 0.046],
          roughness: 0.002,
        },
        sleeves,
      ),
      part(
        on("forearm"),
        {
          from: at(0.325, 1.08, -0.002),
          to: at(0.36, 0.94, 0.028),
          radii: [0.045, 0.028],
          roughness: 0.001,
        },
        sleeves,
      ),
      part(
        on("hand"),
        {
          from: at(0.363, 0.925, 0.033),
          to: at(0.38, 0.875, 0.046),
          radii: [0.029, 0.034],
          depth: 1.25,
        },
        skin,
      ),
      part(
        on("hand"),
        {
          from: at(0.368, 0.905, 0.07),
          to: at(0.362, 0.855, 0.1),
          radii: [0.016, 0.0105],
        },
        skin,
      ),
      ...fingers,
      part(
        on("thigh"),
        {
          from: at(0.095, 0.9, -0.005),
          to: at(0.112, 0.54, 0.012),
          radii: [0.098, 0.062],
          roughness: 0.004,
        },
        trousers,
      ),
      part(
        on("shin"),
        {
          from: at(0.115, 0.5, 0.015),
          to: at(0.12, 0.36, -0.018),
          radii: [0.06, 0.063],
          roughness: 0.005,
        },
        trousers,
      ),
      part(
        on("shin"),
        {
          from: at(0.12, 0.36, -0.018),
          to: at(0.125, 0.12, -0.02),
          radii: [0.066, 0.05],
          roughness: 0.004,
        },
        boots,
      ),
      part(
        on("foot"),
        {
          from: at(0.125, 0.055, -0.045),
          to: at(0.14, 0.04, 0.13),
          radii: [0.052, 0.04],
          roughness: 0.002,
        },
        boots,
      ),
    ];
  });
  return [
    part(
      "hips",
      {
        from: [-0.055, 0.95, -0.005],
        to: [0.055, 0.95, -0.005],
        radii: [0.125, 0.125],
        depth: 0.85,
        roughness: 0.004,
      },
      trousers,
    ),
    part(
      "hips",
      {
        from: [0, 0.86, 0],
        to: [0, 1.04, 0],
        radii: [0.178, 0.15],
        depth: 0.78,
        roughness: 0.009,
      },
      coat,
    ),
    part(
      "spine",
      {
        from: [0, 1.02, 0],
        to: [0, 1.2, -0.005],
        radii: [0.15, 0.158],
        depth: 0.76,
        roughness: 0.006,
      },
      coat,
    ),
    part(
      "chest",
      {
        from: [0, 1.22, -0.005],
        to: [0, 1.37, -0.015],
        radii: [0.165, 0.15],
        depth: 0.76,
        roughness: 0.006,
      },
      coat,
    ),
    part(
      "chest",
      {
        from: [-0.13, 1.425, -0.02],
        to: [0.13, 1.425, -0.02],
        radii: [0.076, 0.076],
        roughness: 0.004,
      },
      coat,
    ),
    part(
      "neck",
      {
        from: [0, 1.45, -0.02],
        to: [0, 1.57, 0],
        radii: [0.062, 0.054],
      },
      skin,
    ),
    part(
      "head",
      {
        from: [0, 1.665, 0.012],
        to: [0, 1.62, 0.03],
        radii: [0.082, 0.062],
        blend: 0.012,
      },
      skin,
    ),
    part(
      "head",
      {
        from: [0, 1.69, 0.092],
        to: [0, 1.652, 0.106],
        radii: [0.009, 0.014],
        blend: 0.012,
      },
      skin,
    ),
    part(
      "head",
      {
        from: [0, 1.715, -0.028],
        to: [0, 1.6, -0.045],
        radii: [0.112, 0.1],
        roughness: 0.003,
        blend: 0.012,
      },
      coat,
    ),
    part(
      "neck",
      {
        from: [-0.05, 1.535, -0.03],
        to: [0.05, 1.535, -0.03],
        radii: [0.088, 0.088],
        roughness: 0.005,
        blend: 0.02,
      },
      coat,
    ),
    ...limbs,
  ];
}
const furOf = (geometry: THREE.BufferGeometry) =>
  growFur(geometry, [
    // Shoulder mantle.
    {
      count: 1500,
      grows: ({ x, y }) => y > 1.3 && y < 1.53 && Math.abs(x) < 0.3,
      length: [0.07, 0.15],
      width: 0.0085,
    },
    // Ragged hem of the coat.
    {
      count: 420,
      grows: ({ x, y }) => y > 0.79 && y < 0.86 && Math.abs(x) < 0.22,
      length: [0.08, 0.2],
      width: 0.009,
    },
    // Boot tops.
    {
      count: 420,
      grows: ({ y }) => y > 0.33 && y < 0.42,
      length: [0.05, 0.11],
      width: 0.007,
    },
  ]);
const shared = {
  bodies: new Map<Outfit, THREE.BufferGeometry>(),
  furs: new Map<Outfit, THREE.BufferGeometry>(),
};
function bodyGeometry(outfit: Outfit) {
  const known = shared.bodies.get(outfit);
  if (known) return known;
  const geometry = createBodyGeometry(bodyParts(outfit), BODY_VOLUME);
  shared.bodies.set(outfit, geometry);
  return geometry;
}
function furGeometry(outfit: Outfit) {
  const known = shared.furs.get(outfit);
  if (known) return known;
  const geometry = furOf(bodyGeometry(outfit));
  shared.furs.set(outfit, geometry);
  return geometry;
}
function createJoints(): Joints {
  const joints = {} as Joints;
  for (const name of JOINT_NAMES) {
    const { parent, at } = JOINTS[name];
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.fromArray(at);
    if (parent) {
      bone.position.sub(new THREE.Vector3().fromArray(JOINTS[parent].at));
      joints[parent].add(bone);
    }
    joints[name] = bone;
  }
  return joints;
}
export type HumanRig = {
  group: THREE.Group;
  /** The whole body inside the group. It tips over when the person falls. */
  body: THREE.Group;
  joints: Joints;
  /** Holds tools in the right hand. */
  grip: THREE.Group;
  dispose: () => void;
};
function clothedMeshes(outfit: Outfit) {
  const skinAndClothes = new THREE.SkinnedMesh(
    bodyGeometry(outfit),
    forestMaterial({ vertexColors: true, roughness: 0.88 }),
  );
  if (!outfit.fur) return [skinAndClothes];
  const fur = new THREE.SkinnedMesh(
    furGeometry(outfit),
    forestMaterial({
      color: outfit.fur,
      vertexColors: true,
      roughness: 0.8,
      side: THREE.DoubleSide,
    }),
  );
  return [skinAndClothes, fur];
}
export function createHumanRig(outfit: Outfit): HumanRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const joints = createJoints();
  body.add(joints.hips);
  group.add(body);
  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(JOINT_NAMES.map((name) => joints[name]));
  const meshes = clothedMeshes(outfit);
  for (const mesh of meshes) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.bind(skeleton, new THREE.Matrix4());
    body.add(mesh);
  }
  const grip = new THREE.Group();
  grip.position.set(-0.015, -0.095, 0.03);
  joints.handR.add(grip);
  const dispose = () => {
    skeleton.dispose();
    for (const mesh of meshes) mesh.material.dispose();
    group.removeFromParent();
  };
  return { group, body, joints, grip, dispose };
}
