import { describe, expect, test } from "bun:test";
import { PerspectiveCamera, Vector3 } from "three";
import type { Look, Slot, SwingResult } from "../../src/domain/types";
import {
  supportPoint,
  SWING_SECONDS,
} from "../../src/render/actors/tool-holds";
import { VIEW_ARM, ViewArm } from "../../src/render/actors/view-arm";
import {
  SHOULDER_IN_VIEW,
  viewHoldAt,
} from "../../src/render/first-person-holds";
import { LARGEST_LAG } from "../../src/render/first-person-view";
import { SPRINT_FOV } from "../../src/render/player-camera";
const LOOKS: Look[] = ["man", "woman"];
const RESULTS: SwingResult[] = ["air", "hit"];
const TOOLS: Slot[] = [1, 2, 3];
const SHAPES = { desktop: 16 / 9, wide: 21 / 9 };
/** Half the thickness of the sleeve at the shoulder, in metres. */
const SLEEVE = 0.09;
const moments = Array.from({ length: 49 }, (_, i) => (i / 48) * SWING_SECONDS);
/** Every pose of both arms while a tool strikes. */
function* poses(look: Look) {
  const right = new ViewArm(look, "R");
  const left = new ViewArm(look, "L");
  for (const slot of TOOLS)
    for (const result of RESULTS)
      for (const sinceSwing of moments) {
        const hold = viewHoldAt({ slot, spear: 1 }, { sinceSwing, result });
        const at = `${slot} ${result} ${sinceSwing.toFixed(2)}`;
        const arm = (side: ViewArm, sign: number, hand: Vector3) => ({
          at,
          side,
          ...side.pose({
            shoulder: SHOULDER_IN_VIEW.clone().multiply(
              new Vector3(sign, 1, 1),
            ),
            hand,
            tool: hold.tool,
            elbow: new Vector3(sign * 0.6, -0.75, -0.1),
          }),
        });
        yield arm(right, -1, hold.hand);
        if (hold.supportGrasp > 0.5) yield arm(left, 1, supportPoint(hold));
      }
}
/** The camera looks to the front of the body, along +Z. */
function cameraOf(aspect: number, [up, across]: readonly [number, number]) {
  const camera = new PerspectiveCamera(SPRINT_FOV, aspect, 0.05, 10);
  camera.rotation.set(up, Math.PI + across, 0, "YXZ");
  camera.updateMatrixWorld();
  return camera;
}
/** The arms follow a quick look a little later, so the camera looks past them. */
const LAGS = [
  [0, 0],
  [LARGEST_LAG, 0],
  [-LARGEST_LAG, 0],
  [0, LARGEST_LAG],
  [0, -LARGEST_LAG],
] as const;
function isVisible(point: Vector3, camera: PerspectiveCamera) {
  const { x, y, z } = point.clone().project(camera);
  return Math.abs(x) < 1 && Math.abs(y) < 1 && Math.abs(z) < 1;
}
for (const look of LOOKS)
  describe(`arms of the ${look} in the first person view`, () => {
    test("never come apart at the elbow or the wrist", () => {
      for (const { shoulder, elbow, wrist } of poses(look)) {
        expect(shoulder.distanceTo(elbow)).toBeCloseTo(VIEW_ARM.upper, 5);
        expect(elbow.distanceTo(wrist)).toBeCloseTo(VIEW_ARM.lower, 5);
      }
    });
    for (const [name, aspect] of Object.entries(SHAPES))
      test(`never show the end of the shoulder on a ${name} screen`, () => {
        const cameras = LAGS.map((lag) => cameraOf(aspect, lag));
        const around = [
          [0, 0, 0],
          [0, SLEEVE, 0],
          [SLEEVE, 0, 0],
          [-SLEEVE, 0, 0],
          [0, 0, SLEEVE],
        ] as const;
        const seen = [...poses(look)].filter(({ shoulder }) =>
          around.some((side) =>
            cameras.some((camera) =>
              isVisible(shoulder.clone().add(new Vector3(...side)), camera),
            ),
          ),
        );
        expect(seen.map(({ at }) => at)).toEqual([]);
      });
  });
