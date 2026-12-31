import { describe, expect, test } from "bun:test";
import {
  Box3,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from "three";
import { PLAYER_SPEED, RUN_SPEED } from "../../src/domain/constants";
import {
  AdventurerMotion,
  type AdventurerPose,
} from "../../src/render/actors/adventurer-motion";
import { createAdventurerRig } from "../../src/render/actors/adventurer-rig";
import {
  LIMBS,
  shoulderWidth,
} from "../../src/render/actors/adventurer-skeleton";
import { bodyGeometry } from "../../src/render/actors/adventurer-body";
import { loft, openShell } from "../../src/render/actors/block-mesh";
import { reachFor } from "../../src/render/actors/limb-reach";
import { NO_SIGN } from "../../src/render/actors/left-arm-signs";
import {
  holdAt,
  supportPoint,
  SWING_SECONDS,
} from "../../src/render/actors/tool-holds";
import type { Look, Slot, SwingResult } from "../../src/domain/types";
const FRAME = 1 / 60;
const STANDING: AdventurerPose = {
  forward: 0,
  sideways: 0,
  rise: 0,
  altitude: 0,
  yaw: 0,
  pitch: 0,
  slot: 1,
  sign: NO_SIGN,
  isCrouching: false,
  isOnLadder: false,
  ground: () => 0,
  sinceSwing: Infinity,
  result: "air",
  collapse: 0,
};
const { upperArm, forearm, ankle, heel, toes } = LIMBS;
const ARM = {
  root: new Vector3(),
  upper: upperArm,
  lower: forearm,
  fold: "front",
} as const;
const LOOKS: Look[] = ["man", "woman"];
const RESULTS: SwingResult[] = ["air", "hit"];
const DOWN = new Vector3(0, -1, 0);
/** Metres above the ground at which a boot still carries the body. */
const GROUND_CONTACT = 0.02;
const TOOLS: Slot[] = [1, 2, 3];
function actor(look: Look = "man") {
  const rig = createAdventurerRig({ look });
  const motion = new AdventurerMotion(rig);
  const play = (change: Partial<AdventurerPose>, seconds: number) => {
    const frames: ReturnType<typeof observe>[] = [];
    for (let i = 0; i < Math.round(seconds / FRAME); i++) {
      motion.update({ ...STANDING, ...change }, FRAME);
      rig.group.updateMatrixWorld(true);
      frames.push(observe());
    }
    return frames;
  };
  const at = (joint: Object3D, point = new Vector3()) =>
    joint.localToWorld(point.clone());
  /** Height of the lower end of a boot, and where its middle is. */
  const sole = (side: "R" | "L") => {
    const ends = [heel, toes].map((z) =>
      at(rig.joints[`foot${side}`], new Vector3(0, -ankle, z)),
    );
    return {
      y: Math.min(...ends.map(({ y }) => y)),
      z: ends.reduce((sum, { z }) => sum + z, 0) / ends.length,
    };
  };
  const observe = () => ({
    hips: at(rig.joints.hips),
    head: at(rig.joints.head),
    handR: at(rig.joints.handR),
    handL: at(rig.joints.handL),
    soles: { R: sole("R"), L: sole("L") },
    lowest: Math.min(sole("R").y, sole("L").y),
    shaft: DOWN.clone()
      .negate()
      .applyQuaternion(rig.grip.getWorldQuaternion(new Quaternion())),
  });
  return { rig, motion, play };
}
/** Six times the volume. It is negative when the faces look inwards. */
function signedVolume(shape: BufferGeometry) {
  const position = shape.getAttribute("position");
  const corner = (i: number) => new Vector3().fromBufferAttribute(position, i);
  let volume = 0;
  for (let i = 0; i < position.count; i += 3)
    volume += corner(i).dot(corner(i + 1).cross(corner(i + 2)));
  return volume;
}
describe("shapes", () => {
  const ring = { rx: 0.1, rz: 0.08 };
  test("faces of a loft look outwards in both orders of its rings", () => {
    const rings = [
      { y: 0, ...ring },
      { y: 0.3, ...ring },
    ];
    expect(signedVolume(loft(rings))).toBeGreaterThan(0);
    expect(signedVolume(loft([...rings].reverse()))).toBeGreaterThan(0);
  });
  test("faces of an open shell look outwards", () => {
    const shell = openShell(
      [
        { y: 0, gap: 0.4, ...ring },
        { y: 0.3, gap: 0.6, ...ring },
      ],
      { thickness: 0.02 },
    );
    expect(signedVolume(shell)).toBeGreaterThan(0);
  });
  for (const look of LOOKS)
    test(`the body of the ${look} stays inside its triangle budget`, () => {
      const body = bodyGeometry(look, "#4f3018");
      expect(body.getAttribute("position").count / 3).toBeLessThan(6000);
    });
});
describe("arm", () => {
  const handOf = (target: Vector3) => {
    const turns = reachFor(ARM, {
      end: target,
      pole: new Vector3(-0.3, -0.4, -0.8),
    });
    return DOWN.clone()
      .multiplyScalar(upperArm)
      .applyQuaternion(turns.upper)
      .add(DOWN.clone().multiplyScalar(forearm).applyQuaternion(turns.lower));
  };
  test("puts the hand on a point within reach", () => {
    const target = new Vector3(0.1, -0.2, 0.35);
    expect(handOf(target).distanceTo(target)).toBeLessThan(1e-6);
  });
  test("stretches towards a point that is too far", () => {
    const hand = handOf(new Vector3(0, 0, 9));
    expect(hand.length()).toBeCloseTo(upperArm + forearm, 2);
    expect(hand.clone().normalize().z).toBeCloseTo(1, 5);
  });
});
for (const look of LOOKS)
  describe(`tool holds of the ${look}`, () => {
    const moments = Array.from(
      { length: 25 },
      (_, i) => (i / 24) * SWING_SECONDS,
    );
    const reach = upperArm + forearm;
    const blows = RESULTS.flatMap((result) =>
      moments.map((sinceSwing) => ({ sinceSwing, result })),
    );
    test("the right hand reaches every hold of every blow", () => {
      const right = new Vector3(-shoulderWidth(look), 0, 0);
      for (const slot of TOOLS)
        for (const blow of blows)
          expect(holdAt(slot, blow).hand.distanceTo(right)).toBeLessThanOrEqual(
            reach,
          );
    });
    test("the left hand reaches the spear while it helps", () => {
      const left = new Vector3(shoulderWidth(look), 0, 0);
      for (const blow of blows) {
        const hold = holdAt(2, blow);
        if (hold.supportGrasp === 1)
          expect(supportPoint(hold).distanceTo(left)).toBeLessThanOrEqual(
            reach,
          );
      }
    });
  });
describe("main character", () => {
  test("has its eyes at the camera and its soles on the ground", () => {
    const { rig } = actor();
    const bounds = new Box3().setFromObject(rig.group);
    expect(bounds.min.y).toBeCloseTo(0, 2);
    expect(rig.joints.head.getWorldPosition(new Vector3()).y).toBeCloseTo(
      1.44,
      1,
    );
  });
  test("holds the spear with both hands and points it to the front", () => {
    const { play } = actor();
    const { handR, handL, shaft } = play({ slot: 2 }, 1).at(-1)!;
    const alongShaft = handL.clone().sub(handR).normalize();
    expect(alongShaft.dot(shaft)).toBeGreaterThan(0.99);
    expect(shaft.z).toBeGreaterThan(0.9);
  });
  test("raises the axe and brings it down in front", () => {
    const { play } = actor();
    play({}, 1);
    const blow = Array.from(
      { length: 29 },
      (_, i) => play({ sinceSwing: i * FRAME }, FRAME)[0]!,
    );
    const highest = blow.reduce((a, b) => (b.handR.y > a.handR.y ? b : a));
    const furthest = blow.reduce((a, b) => (b.handR.z > a.handR.z ? b : a));
    expect(highest.handR.y).toBeGreaterThan(1.45);
    expect(highest.shaft.z).toBeLessThan(0);
    expect(furthest.handR.y).toBeLessThan(1.15);
    expect(furthest.shaft.z).toBeGreaterThan(0.7);
  });
  // Both feet of a runner are in the air for a moment.
  for (const [name, forward, sideways, highest] of [
    ["standing", 0, 0, 0.02],
    ["walking", PLAYER_SPEED, 0, 0.09],
    ["running", RUN_SPEED, 0, 0.16],
    ["walking backwards", -PLAYER_SPEED, 0, 0.09],
    ["stepping sideways", 0, PLAYER_SPEED, 0.09],
  ] as const)
    test(`${name} never puts a foot into the ground or far above it`, () => {
      const { play } = actor();
      const heights = play({ forward, sideways }, 2).map(
        ({ lowest }) => lowest,
      );
      expect(Math.min(...heights)).toBeGreaterThan(-0.01);
      expect(Math.max(...heights)).toBeLessThan(highest);
      expect(Math.min(...heights)).toBeLessThan(0.02);
    });
  test("climbs with alternating hands and falls without the ladder pose", () => {
    const { motion, play } = actor();
    const climb = play({ rise: 2.4, altitude: 1, isOnLadder: true }, 2).slice(
      60,
    );
    expect(motion.isClimbing).toBe(true);
    const lead = climb.map(({ handR, handL }) => handR.y - handL.y);
    expect(Math.max(...lead)).toBeGreaterThan(0.2);
    expect(Math.min(...lead)).toBeLessThan(-0.2);
    play({ rise: -8, altitude: 1 }, 1);
    expect(motion.isClimbing).toBe(false);
  });
  test("a crouch lowers the head and keeps the soles on the ground", () => {
    const { play } = actor();
    const standing = play({}, 1).at(-1)!;
    const crouching = play({ isCrouching: true }, 1).at(-1)!;
    expect(standing.head.y - crouching.head.y).toBeGreaterThan(0.35);
    expect(crouching.lowest).toBeGreaterThan(-0.01);
    expect(crouching.lowest).toBeLessThan(0.02);
  });
  test("a landing bends the knees, and then the body stands up again", () => {
    const { play } = actor();
    const { hips } = play({}, 1).at(-1)!;
    play({ rise: 3, altitude: 0.5 }, 0.3);
    play({ rise: -4, altitude: 0.5 }, 0.3);
    const landing = play({}, 1.5);
    const lowest = Math.min(...landing.map((frame) => frame.hips.y));
    expect(hips.y - lowest).toBeGreaterThan(0.05);
    expect(landing.at(-1)!.hips.y).toBeCloseTo(hips.y, 2);
  });
  test("the feet stand on both sides of a slope", () => {
    const { play } = actor();
    const { soles } = play({ ground: (x) => x * 0.5 }, 1).at(-1)!;
    expect(soles.L.y).toBeGreaterThan(soles.R.y + 0.05);
  });
  test("lies on the ground after a collapse", () => {
    const { rig, play } = actor();
    play({ collapse: 1 }, 1);
    const head = rig.joints.head.getWorldPosition(new Vector3());
    expect(head.y).toBeGreaterThan(0);
    expect(head.y).toBeLessThan(0.5);
  });
  for (const forward of [PLAYER_SPEED, RUN_SPEED, -PLAYER_SPEED])
    test(`feet on the ground do not slide much at ${forward} m/s`, () => {
      const { play } = actor();
      const frames = play({ forward }, 3);
      const speeds = frames
        .slice(1)
        .flatMap((frame, i) =>
          (["R", "L"] as const)
            .filter((side) => frame.soles[side].y < GROUND_CONTACT)
            .map(
              (side) =>
                (frame.soles[side].z - frames[i]!.soles[side].z) / FRAME,
            ),
        );
      const median = speeds.sort((x, y) => x - y)[speeds.length >> 1]!;
      expect(Math.abs(median + forward)).toBeLessThan(Math.abs(forward) * 0.1);
    });
});
