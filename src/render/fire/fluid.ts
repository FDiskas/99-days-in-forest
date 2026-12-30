import * as THREE from "three";
import {
  Storage3DTexture,
  type ComputeNode,
  type Node,
  type StorageTextureNode,
  type WebGPURenderer,
} from "three/webgpu";
import {
  Fn,
  If,
  float,
  floor,
  instanceIndex,
  mix,
  storageTexture,
  texture3D,
  textureStore,
  uniform,
  uniformArray,
  uvec3,
  vec3,
  vec4,
} from "three/tsl";
import { snoiseVec3 } from "three/addons/tsl/math/curlNoise.js";
/**
 * Smoke and heat on a grid, solved on the graphics card. The method follows the
 * three.js example webgpu_volume_fire (MIT): semi-Lagrangian advection, buoyancy,
 * curl noise turbulence and a few warm-started Jacobi steps for the pressure.
 */
const GRID = { x: 64, y: 96, z: 64 } as const;
const CELL_COUNT = GRID.x * GRID.y * GRID.z;
const CELL = 0.053;
export const VOLUME_SIZE = /*@__PURE__*/ new THREE.Vector3(
  GRID.x,
  GRID.y,
  GRID.z,
).multiplyScalar(CELL);
/** The grid starts below the ground, because the flow must fade out at its borders. */
const VOLUME_FLOOR = -0.45;
export const VOLUME_CENTER = /*@__PURE__*/ new THREE.Vector3(
  0,
  VOLUME_FLOOR + VOLUME_SIZE.y / 2,
  0,
);
const STEP_SECONDS = 1 / 60;
const MAX_STEPS_PER_FRAME = 2;
const BUOYANCY = 2.9;
const SMOKE_WEIGHT = 0.05;
const TURBULENCE = 1.6;
const TURBULENCE_FREQUENCY = 10;
const VELOCITY_DAMPING = 0.35;
const COOLING = 3;
/** Heat lost per second at any temperature. It gives the flames sharp tips. */
const RADIATION = 0.8;
const SMOKE_DISSIPATION = 0.42;
/** Share of the smoke that stays at the edge of the grid, so that it cannot pile up. */
const EDGE_KEEP = 0.9;
const GAS_RATE = 22;
const RICHEST_GAS = 1.4;
/** Burning gas keeps its heat while it rises. This makes flames, not a glowing ball. */
const GAS_BURNED_PER_SECOND = 1.35;
const IGNITION_RATE = 14;
/** Burning gas needs more room, so it pushes the air away and the flames get thick. */
const EXPANSION = 0.012;
const SMOKE_RATE = 5;
export const HOTTEST = 2;
/** People near the fire drag air along. */
export const MAX_STIRRERS = 4;
const STIR_RADIUS = 0.75;
const STIR_STRENGTH = 6;
export type Stirrer = { position: THREE.Vector3; velocity: THREE.Vector3 };
type Vec3Node = Node<"vec3">;
type Sampler = {
  sample: (uvw: Vec3Node) => Sampler;
  level: (n: number) => Node<"vec4">;
};
function gridTexture(name: string) {
  const texture = new Storage3DTexture(GRID.x, GRID.y, GRID.z);
  texture.name = name;
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.HalfFloatType;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  return texture;
}
const gridSize = /*@__PURE__*/ vec3(GRID.x, GRID.y, GRID.z);
export const volumeSize = /*@__PURE__*/ vec3(...VOLUME_SIZE.toArray());
export const volumeCenter = /*@__PURE__*/ vec3(...VOLUME_CENTER.toArray());
const cellCoordinate = () =>
  uvec3(
    instanceIndex.mod(GRID.x),
    instanceIndex.div(GRID.x).mod(GRID.y),
    instanceIndex.div(GRID.x * GRID.y),
  );
type Coordinate = Node<"uvec3">;
const cellCenter = (coordinate: Coordinate) =>
  vec3(coordinate).add(0.5).div(gridSize);
export const toWorld = (uvw: Vec3Node) =>
  uvw.sub(0.5).mul(volumeSize).add(volumeCenter);
export const toGrid = (position: Vec3Node) =>
  position.sub(volumeCenter).div(volumeSize).add(0.5);
/** Distance to the nearest face of the grid, as a share of its size. */
export const borderGap = (uvw: Vec3Node) => {
  const gap = uvw.min(uvw.oneMinus());
  return gap.x.min(gap.y).min(gap.z);
};
/** Like borderGap, but without the bottom, where the fire stands. */
export const airGap = (uvw: Vec3Node) => {
  const side = uvw.xz.min(uvw.xz.oneMinus());
  return side.x.min(side.y).min(uvw.y.oneMinus());
};
const axes = [
  { step: vec3(1 / GRID.x, 0, 0), part: "x" },
  { step: vec3(0, 1 / GRID.y, 0), part: "y" },
  { step: vec3(0, 0, 1 / GRID.z), part: "z" },
] as const;
/** The type definitions of three.js do not know that a storage texture is readable. */
const readable = (texture: Storage3DTexture) =>
  texture as unknown as THREE.Data3DTexture;
const read = (texture: Storage3DTexture, uvw: Vec3Node) =>
  texture3D(readable(texture), uvw, 0);
const store = (
  target: Storage3DTexture | StorageTextureNode,
  coordinate: Coordinate,
  value: Node<"vec4">,
) =>
  textureStore(
    target as Storage3DTexture,
    coordinate as never,
    value,
  ).toWriteOnly();
export class FireFluid {
  private readonly time = uniform(0);
  private readonly stirrerPositions = uniformArray<"vec4">(
    Array.from({ length: MAX_STIRRERS }, () => new THREE.Vector4()),
  );
  private readonly stirrerVelocities = uniformArray<"vec4">(
    Array.from({ length: MAX_STIRRERS }, () => new THREE.Vector4()),
  );
  private readonly velocityA = gridTexture("fire velocity A");
  private readonly velocityB = gridTexture("fire velocity B");
  private readonly smokeA = gridTexture("fire smoke A");
  private readonly smokeB = gridTexture("fire smoke B");
  private readonly pressureA = gridTexture("fire pressure A");
  private readonly pressureB = gridTexture("fire pressure B");
  private readonly divergence = gridTexture("fire divergence");
  private readonly curl = gridTexture("fire curl noise");
  /** Red is smoke, green is heat, blue is the age in seconds, alpha is burnable gas. */
  private readonly smoke = texture3D(readable(this.smokeA));
  private readonly nextSmoke = storageTexture(this.smokeB).toWriteOnly();
  private readonly passes: ComputeNode[];
  private readonly prepareCurl: ComputeNode;
  private isPrepared = false;
  private pendingSeconds = 0;
  /** @param heat Share of the full flame, 0 when there is no fuel. */
  constructor(private readonly heat: Node<"float">) {
    this.curl.wrapS = this.curl.wrapT = this.curl.wrapR = THREE.RepeatWrapping;
    this.prepareCurl = this.curlPass();
    this.passes = [
      this.velocityPass(),
      this.divergencePass(),
      this.pressurePass(this.pressureA, this.pressureB),
      this.pressurePass(this.pressureB, this.pressureA),
      this.projectionPass(),
      this.smokePass(),
    ];
  }
  sampleSmoke(uvw: Vec3Node) {
    return (this.smoke as unknown as Sampler).sample(uvw).level(0);
  }
  sampleVelocity(uvw: Vec3Node) {
    return read(this.velocityA, uvw).xyz;
  }
  update(renderer: WebGPURenderer, dt: number, stirrers: Stirrer[]) {
    this.placeStirrers(stirrers);
    this.pendingSeconds = Math.min(
      this.pendingSeconds + dt,
      STEP_SECONDS * MAX_STEPS_PER_FRAME,
    );
    while (this.pendingSeconds >= STEP_SECONDS * 0.99) {
      this.pendingSeconds = Math.max(0, this.pendingSeconds - STEP_SECONDS);
      this.step(renderer);
    }
  }
  step(renderer: WebGPURenderer) {
    if (!this.isPrepared) {
      void renderer.compute(this.prepareCurl);
      this.isPrepared = true;
    }
    this.time.value += STEP_SECONDS;
    void renderer.compute(this.passes);
    this.swapSmoke();
  }
  dispose() {
    for (const texture of [
      this.velocityA,
      this.velocityB,
      this.smokeA,
      this.smokeB,
      this.pressureA,
      this.pressureB,
      this.divergence,
      this.curl,
    ])
      texture.dispose();
    for (const pass of [...this.passes, this.prepareCurl]) pass.dispose();
  }
  private placeStirrers(stirrers: Stirrer[]) {
    for (let i = 0; i < MAX_STIRRERS; i++) {
      const position = this.stirrerPositions.array![i] as THREE.Vector4;
      const velocity = this.stirrerVelocities.array![i] as THREE.Vector4;
      const stirrer = stirrers[i];
      if (!stirrer) {
        velocity.set(0, 0, 0, 0);
        continue;
      }
      const { x, y, z } = stirrer.position;
      position.set(x, y, z, 1);
      velocity.set(...stirrer.velocity.toArray(), 1);
    }
  }
  private swapSmoke() {
    const written = this.nextSmoke.value;
    this.nextSmoke.value = this.smoke.value as THREE.Texture;
    this.smoke.value = written;
  }
  private curlPass() {
    return Fn(() => {
      const coordinate = cellCoordinate().toVar();
      const p = cellCenter(coordinate)
        .mul(vec3(GRID.x / GRID.y, 1, GRID.z / GRID.y))
        .mul(TURBULENCE_FREQUENCY)
        .toVar();
      const reach = 0.1;
      const slope = (offset: Vec3Node) =>
        (snoiseVec3(p.add(offset)) as unknown as Vec3Node)
          .sub(snoiseVec3(p.sub(offset)) as unknown as Vec3Node)
          .toVar();
      const dx = slope(vec3(reach, 0, 0));
      const dy = slope(vec3(0, reach, 0));
      const dz = slope(vec3(0, 0, reach));
      const curl = vec3(dy.z.sub(dz.y), dz.x.sub(dx.z), dx.y.sub(dy.x)).div(
        2 * reach,
      );
      store(this.curl, coordinate, vec4(curl, 0));
    })()
      .compute(CELL_COUNT)
      .setName("Fire curl noise");
  }
  private velocityPass() {
    return Fn(() => {
      const coordinate = cellCoordinate().toVar();
      const uvw = cellCenter(coordinate).toVar();
      const origin = uvw.sub(
        this.sampleVelocity(uvw).div(volumeSize).mul(STEP_SECONDS),
      );
      const velocity = this.sampleVelocity(origin).toVar();
      const { r: smoke, g: heat, b: age } = this.sampleSmoke(uvw).toVar();
      const lift = heat.mul(BUOYANCY).sub(smoke.mul(SMOKE_WEIGHT));
      const flameNoise = read(
        this.curl,
        uvw.add(vec3(0, age.mul(-0.06), age.mul(0.013))),
      ).xyz;
      const airNoise = read(
        this.curl,
        uvw.mul(0.5).add(vec3(0, this.time.mul(0.025), this.time.mul(0.006))),
      ).xyz;
      const swirl = flameNoise
        .mul(heat)
        .mul(age.mul(-0.1).exp())
        .add(airNoise.mul(smoke).mul(0.2))
        .mul(TURBULENCE);
      velocity.addAssign(
        vec3(0, lift, 0)
          .add(swirl)
          .mul(VOLUME_SIZE.y * STEP_SECONDS),
      );
      velocity.mulAssign(1 - VELOCITY_DAMPING * STEP_SECONDS);
      velocity.addAssign(this.stir(toWorld(uvw)));
      velocity.mulAssign(borderGap(uvw).smoothstep(float(0), float(0.08)));
      store(this.velocityB, coordinate, vec4(velocity, 0));
    })()
      .compute(CELL_COUNT)
      .setName("Fire velocity");
  }
  private stir(position: Vec3Node) {
    const wind = vec3(0).toVar();
    for (let i = 0; i < MAX_STIRRERS; i++) {
      const person = this.stirrerPositions.element(
        i,
      ) as unknown as Node<"vec4">;
      const velocity = this.stirrerVelocities.element(
        i,
      ) as unknown as Node<"vec4">;
      const closeness = position
        .distance(person.xyz)
        .smoothstep(float(0), float(STIR_RADIUS))
        .oneMinus();
      wind.addAssign(velocity.xyz.mul(velocity.w).mul(closeness));
    }
    return wind.mul(STIR_STRENGTH * STEP_SECONDS);
  }
  private divergencePass() {
    return Fn(() => {
      const coordinate = cellCoordinate().toVar();
      const uvw = cellCenter(coordinate).toVar();
      const [x, y, z] = axes.map(({ step, part }) =>
        read(this.velocityB, uvw.add(step))[part].sub(
          read(this.velocityB, uvw.sub(step))[part],
        ),
      ) as [Node<"float">, Node<"float">, Node<"float">];
      const gas = this.sampleSmoke(uvw).a;
      const divergence = x
        .add(y)
        .add(z)
        .mul(0.5)
        .sub(gas.min(1).mul(EXPANSION));
      store(this.divergence, coordinate, vec4(divergence, 0, 0, 0));
    })()
      .compute(CELL_COUNT)
      .setName("Fire divergence");
  }
  private pressurePass(source: Storage3DTexture, target: Storage3DTexture) {
    return Fn(() => {
      const coordinate = cellCoordinate().toVar();
      const uvw = cellCenter(coordinate).toVar();
      const sum = float(0).toVar();
      for (const { step } of axes) {
        sum.addAssign(read(source, uvw.add(step)).x);
        sum.addAssign(read(source, uvw.sub(step)).x);
      }
      const pressure = sum.sub(read(this.divergence, uvw).x).div(6);
      store(target, coordinate, vec4(pressure, 0, 0, 0));
    })()
      .compute(CELL_COUNT)
      .setName("Fire pressure");
  }
  private projectionPass() {
    return Fn(() => {
      const coordinate = cellCoordinate().toVar();
      const uvw = cellCenter(coordinate).toVar();
      const [x, y, z] = axes.map(({ step }) =>
        read(this.pressureA, uvw.add(step)).x.sub(
          read(this.pressureA, uvw.sub(step)).x,
        ),
      ) as [Node<"float">, Node<"float">, Node<"float">];
      const velocity = read(this.velocityB, uvw)
        .xyz.sub(vec3(x, y, z).mul(0.5))
        .toVar();
      If(toWorld(uvw).y.lessThan(CELL), () => {
        velocity.y.assign(velocity.y.max(0));
      });
      store(this.velocityA, coordinate, vec4(velocity, 0));
    })()
      .compute(CELL_COUNT)
      .setName("Fire projection");
  }
  private smokePass() {
    return Fn(() => {
      const coordinate = cellCoordinate().toVar();
      const uvw = cellCenter(coordinate).toVar();
      const origin = uvw
        .sub(this.sampleVelocity(uvw).div(volumeSize).mul(STEP_SECONDS))
        .toVar();
      const carried = this.sampleSmoke(origin).toVar();
      const smoke = carried.r.mul(1 - SMOKE_DISSIPATION * STEP_SECONDS).toVar();
      smoke.mulAssign(
        mix(EDGE_KEEP, 1, airGap(uvw).smoothstep(float(0), float(0.16))),
      );
      const heat = carried.g
        .mul(1 - COOLING * STEP_SECONDS)
        .sub(RADIATION * STEP_SECONDS)
        .max(0)
        .toVar();
      // The nearest cell keeps ages sharp. Interpolation would average them away.
      const nearest = floor(origin.mul(gridSize)).add(0.5).div(gridSize);
      const age = this.sampleSmoke(nearest).b.add(STEP_SECONDS).toVar();
      If(smoke.lessThan(0.01), () => {
        age.assign(0);
      });
      const source = this.burningWood(toWorld(uvw), uvw).toVar();
      const freshSmoke = source.mul(SMOKE_RATE * STEP_SECONDS).toVar();
      smoke.addAssign(freshSmoke);
      const gas = carried.a
        .sub(GAS_BURNED_PER_SECOND * STEP_SECONDS)
        .max(0)
        .add(source.mul(GAS_RATE * STEP_SECONDS))
        .min(RICHEST_GAS)
        .toVar();
      heat.assign(
        mix(heat, HOTTEST, gas.saturate().mul(IGNITION_RATE * STEP_SECONDS)),
      );
      age.assign(mix(age, 0, freshSmoke.div(smoke.max(0.001)).saturate()));
      store(this.nextSmoke, coordinate, vec4(smoke, heat, age, gas));
    })()
      .compute(CELL_COUNT)
      .setName("Fire smoke");
  }
  /** Flickering tongues between the logs. The burning area grows with the fuel. */
  private burningWood(position: Vec3Node, uvw: Vec3Node) {
    const reach = this.heat.mul(0.2).add(0.28);
    const disc = position.xz
      .length()
      .smoothstep(reach.mul(0.35), reach)
      .oneMinus();
    const layer = position.y
      .smoothstep(float(0.02), float(0.12))
      .mul(position.y.smoothstep(float(0.28), float(0.42)).oneMinus());
    const noise = read(
      this.curl,
      uvw
        .mul(vec3(3.2, 1.2, 3.2))
        .add(vec3(0, this.time.mul(-0.21), this.time.mul(0.08))),
    );
    const flicker = noise.x
      .add(noise.y.mul(0.6))
      .mul(0.14)
      .add(0.55)
      .saturate();
    return disc
      .mul(layer)
      .mul(flicker.mul(0.85).add(0.15))
      .mul(this.heat.mul(0.55).add(0.45))
      .mul(this.heat.smoothstep(float(0), float(0.25)));
  }
}
