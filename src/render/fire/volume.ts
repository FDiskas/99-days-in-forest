import * as THREE from "three";
import { NodeMaterial, type Node } from "three/webgpu";
import {
  Break,
  Fn,
  If,
  Loop,
  cameraPosition,
  float,
  frameId,
  interleavedGradientNoise,
  mix,
  positionView,
  positionWorld,
  screenCoordinate,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { snoise } from "three/addons/tsl/math/curlNoise.js";
import { daylight } from "../materials";
import {
  airGap,
  HOTTEST,
  toGrid,
  VOLUME_CENTER,
  VOLUME_SIZE,
  volumeCenter,
  volumeSize,
  type FireFluid,
} from "./fluid";
import type { SmoothNoise } from "./noise-texture";
const RAY_STEPS = { fine: 72, coarse: 30 } as const;
/** Metres between samples in clear air and inside fire or smoke. */
const EMPTY_STRIDE = 0.13;
const FIRE_STRIDE = { fine: 0.045, coarse: 0.11 } as const;
const GOLDEN_RATIO = 0.618034;
/** Brightness of a flame that is too thick to look through. */
const FLAME_RADIANCE = 5;
const FLAME_EXTINCTION = 4;
const SMOKE_EXTINCTION = 1.15;
const FIRELIT_SMOKE = 0.32;
const OPAQUE_ENOUGH = 0.02;
type Vec3Node = Node<"vec3">;
type FloatNode = Node<"float">;
type FireSample = { smoke: FloatNode; heat: FloatNode; age: FloatNode };
export type FireSource = (position: Vec3Node) => FireSample;
/** Dark red, orange and pale yellow, like the example webgpu_volume_fire. */
const fireRamp = /*@__PURE__*/ Fn(([heat]: [FloatNode]) => {
  const red = vec3(1, 0.075, 0.006).mul(
    heat.smoothstep(float(0.05), float(0.35)),
  );
  const orange = mix(
    red,
    vec3(1, 0.17, 0.0015),
    heat.smoothstep(float(0.35), float(0.65)),
  );
  return mix(
    orange,
    vec3(1, 0.6, 0.15),
    heat.smoothstep(float(0.65), float(1)),
  );
});
/** Reads the simulated grid and adds detail that is finer than its cells. */
export const simulatedFire =
  (fluid: FireFluid): FireSource =>
  (position) => {
    const uvw = toGrid(position).toVar();
    const warped = uvw
      .add(fluid.sampleVelocity(uvw).div(volumeSize).mul(0.06))
      .clamp(0, 1)
      .toVar();
    const { r, g: heat, b: age } = fluid.sampleSmoke(warped).toVar();
    const detail = (
      snoise(
        position.mul(9).add(vec3(0, age.mul(-2), 0)) as never,
      ) as unknown as FloatNode
    )
      .mul(0.35)
      .add(0.85);
    const fade = airGap(warped).smoothstep(float(0), float(0.2));
    return { smoke: r.mul(detail).mul(fade), heat: heat.mul(fade), age };
  };
type NoiseFlame = { strength: FloatNode; time: FloatNode; noise: SmoothNoise };
/** Browsers without WebGPU cannot simulate, so rising noise shapes the flame. */
export const noiseFire =
  ({ strength, time, noise: smoothNoise }: NoiseFlame): FireSource =>
  (position) => {
    const height = position.y.div(strength.mul(1.5).add(0.6)).toVar();
    const rising = position
      .mul(vec3(3.4, 1.9, 3.4))
      .sub(vec3(0, time.mul(3.1), 0))
      .toVar();
    const noise = smoothNoise
      .at(rising)
      .add(smoothNoise.at(rising.mul(2.3)).mul(0.5))
      .toVar();
    const width = height.mul(-0.6).add(1).max(0.2).mul(0.82);
    const core = position.xz.length().div(width).oneMinus().mul(1.9);
    const tongues = noise.mul(height.add(0.35)).mul(0.9);
    const heat = core
      .add(tongues)
      .sub(height.mul(1.25))
      .clamp(0, 1.7)
      .mul(position.y.smoothstep(float(0.02), float(0.2)))
      .mul(height.smoothstep(float(0.9), float(1.35)).oneMinus())
      .mul(strength.smoothstep(float(0), float(0.2)));
    return { smoke: heat.mul(0.6), heat, age: height };
  };
type VolumeOptions = {
  source: FireSource;
  /** Negative view depth of the solid scene behind each pixel. */
  sceneViewZ: Node<"float">;
  /** 0 clear, 1 invisible in fog, for the whole fire. */
  haze: FloatNode;
};
/** Marches a ray through the fire for every pixel of its bounding box. */
export class FireVolume {
  readonly mesh: THREE.Mesh;
  private readonly steps = uniform(RAY_STEPS.fine, "int");
  private readonly fireStride = uniform(FIRE_STRIDE.fine as number);
  constructor(options: VolumeOptions) {
    const material = new NodeMaterial();
    material.side = THREE.BackSide;
    material.transparent = true;
    material.depthWrite = material.depthTest = false;
    material.fog = false;
    material.blending = THREE.NoBlending;
    material.fragmentNode = this.march(options);
    this.mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...VOLUME_SIZE.toArray()),
      material,
    );
    this.mesh.position.copy(VOLUME_CENTER);
  }
  setDetail(detail: keyof typeof RAY_STEPS) {
    this.steps.value = RAY_STEPS[detail];
    this.fireStride.value = FIRE_STRIDE[detail];
  }
  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
  private march({ source, sceneViewZ, haze }: VolumeOptions) {
    return Fn(() => {
      const ray = positionWorld.sub(cameraPosition).normalize().toVar();
      const toCenter = volumeCenter.sub(cameraPosition);
      const middle = toCenter.div(ray);
      const extent = volumeSize.mul(0.5).div(ray.abs());
      const enter = middle.sub(extent).toVar();
      const leave = middle.add(extent).toVar();
      const start = enter.x.max(enter.y).max(enter.z).max(0).toVar();
      const solid = sceneViewZ.div(positionView.z).mul(positionView.length());
      const end = leave.x.min(leave.y).min(leave.z).min(solid).toVar();
      end.lessThanEqual(start).discard();
      const stride = float(EMPTY_STRIDE).toVar();
      const jitter = interleavedGradientNoise(screenCoordinate.xy)
        .add(float(frameId).mul(GOLDEN_RATIO))
        .fract();
      const travelled = start.add(stride.mul(jitter)).toVar();
      const light = vec3(0).toVar();
      const clearness = float(1).toVar();
      const skyLight = mix(
        vec3(0.004, 0.006, 0.01),
        vec3(0.17, 0.18, 0.19),
        daylight,
      ).toVar();
      Loop(this.steps, () => {
        const position = cameraPosition.add(ray.mul(travelled)).toVar();
        const { smoke, heat } = source(position);
        const density = smoke.toVar();
        const temperature = heat.toVar();
        stride.assign(EMPTY_STRIDE);
        If(density.add(temperature).greaterThan(0.004), () => {
          stride.assign(this.fireStride);
          const flame = temperature.min(1.5).mul(FLAME_EXTINCTION).toVar();
          const thickness = density.mul(SMOKE_EXTINCTION).add(flame).toVar();
          const passed = thickness.mul(stride).negate().exp().toVar();
          const glow = fireRamp(temperature.div(HOTTEST).saturate())
            .mul(FLAME_RADIANCE)
            .mul(flame.div(thickness.max(0.0001)));
          const fireLight = vec3(1, 0.36, 0.09)
            .mul(FIRELIT_SMOKE)
            .div(position.y.mul(position.y).add(0.6));
          light.addAssign(
            glow
              .add(skyLight.add(fireLight).mul(flame.negate().exp()))
              .mul(passed.oneMinus())
              .mul(clearness),
          );
          clearness.mulAssign(passed);
        });
        travelled.addAssign(stride);
        If(
          clearness.lessThan(OPAQUE_ENOUGH).or(travelled.greaterThan(end)),
          () => {
            Break();
          },
        );
      });
      const visible = haze.oneMinus();
      return vec4(light.mul(visible), clearness.oneMinus().mul(visible));
    })();
  }
}
