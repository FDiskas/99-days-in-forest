import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { DETAILS } from "../../src/render/detail";
import { FlameLights } from "../../src/render/flame-lights";

const VIEWER = new THREE.Vector3(0, 2, 0);
const REACH = 13;
/** Sees everything. */
const EVERYWHERE = new THREE.Frustum().setFromProjectionMatrix(
  new THREE.OrthographicCamera(-999, 999, 999, -999, -999, 999)
    .projectionMatrix,
);
function camp() {
  const scene = new THREE.Scene();
  const flames = new FlameLights(scene);
  flames.setDetail(DETAILS.finest);
  const burn = () => {
    [flames.hearth, ...flames.shadowTorches].forEach((light, i) => {
      light.moveTo(i * 5, 2, 0);
      light.shine(26, REACH);
      light.object.shadow.needsUpdate = false;
    });
  };
  const drawn = () =>
    [flames.hearth, ...flames.shadowTorches].filter(({ object }) => {
      const { needsUpdate } = object.shadow;
      object.shadow.needsUpdate = false;
      return needsUpdate;
    });
  return { scene, flames, burn, drawn };
}

describe("the lights of flames", () => {
  test("high quality has shadows of the campfire and four torches, low quality none", () => {
    const { scene, flames } = camp();
    const lights = () =>
      scene.children.filter((object) => object instanceof THREE.PointLight);
    const casting = () => lights().filter((light) => light.castShadow).length;
    expect(casting()).toBe(5);
    flames.setDetail(DETAILS.coarse);
    expect(casting()).toBe(0);
    expect(lights()).toHaveLength(3);
  });
  test("take turns with their shadows, so that one frame never pays for all", () => {
    const { flames, burn, drawn } = camp();
    burn();
    const turns = [0, 0.01, 0.02, 0.03, 0.04].flatMap((clock) => {
      flames.castShadows(clock, EVERYWHERE, []);
      const lights = drawn();
      expect(lights.length).toBeLessThanOrEqual(1);
      return lights;
    });
    expect(new Set(turns).size).toBe(5);
  });
  test("draw shadows again soon only where somebody moves", () => {
    const { flames, burn, drawn } = camp();
    burn();
    const mover = { x: -REACH + 1, z: 0 };
    for (const clock of [0, 0.01, 0.02, 0.03, 0.04])
      flames.castShadows(clock, EVERYWHERE, [mover]);
    drawn();
    flames.castShadows(0.1, EVERYWHERE, [mover]);
    expect(drawn()).toEqual([flames.hearth]);
  });
  test("extend the view to a camp behind the fog, but not to one too far away", () => {
    const { flames } = camp();
    const viewAt = (metres: number) => {
      flames.hearth.moveTo(metres, 2, 0);
      flames.hearth.shine(26, REACH);
      return flames.viewDistanceFrom(VIEWER);
    };
    expect(viewAt(80)).toBeCloseTo(80 + REACH);
    expect(viewAt(115)).toBe(DETAILS.finest.flameSight);
    expect(viewAt(200)).toBe(0);
    flames.hearth.shine(0, REACH);
    expect(flames.viewDistanceFrom(VIEWER)).toBe(0);
  });
});
