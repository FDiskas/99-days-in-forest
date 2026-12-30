import * as THREE from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { float, Fn, mix, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import { polar } from "../domain/math";
import { terrainHeight } from "./terrain-data";
const SEGMENTS = 320;
/** Metres. Most of the strip is ash that fades out, the embers lie in its middle. */
const WIDTH = 0.8;
/** Vertices across the strip, so that it bends with the ground. */
const ROWS = 3;
const LIFT = 0.035;
/** Smaller changes of the radius cannot be seen. */
const REDRAW_STEP = 0.01;
/** Grains along the whole circle. Whole numbers hide the seam. */
const EMBERS_AROUND = 900;
const CLUSTERS_AROUND = 64;
const EMBERS_ACROSS = 9;
const hash = /*@__PURE__*/ Fn(([p]: [Node<"vec2">]) =>
  p.dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract(),
);
const tint = (hex: string) => {
  const { r, g, b } = new THREE.Color(hex);
  return vec3(r, g, b);
};
/** A line of embers at the exact edge of the firelight, where animals turn back. */
export class SafeRing {
  readonly object: THREE.Mesh;
  private readonly time = uniform(0);
  private readonly positions: THREE.BufferAttribute;
  private drawnRadius = 0;
  constructor(private readonly seed: number) {
    const vertices = (SEGMENTS + 1) * ROWS;
    this.positions = new THREE.BufferAttribute(
      new Float32Array(vertices * 3),
      3,
    );
    this.positions.setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute(
      "uv",
      new THREE.Float32BufferAttribute(
        Array.from({ length: vertices }, (_, i) => [
          Math.floor(i / ROWS) / SEGMENTS,
          (i % ROWS) / (ROWS - 1),
        ]).flat(),
        2,
      ),
    );
    geometry.setIndex(
      Array.from({ length: SEGMENTS }, (_, segment) =>
        Array.from({ length: ROWS - 1 }, (_, row) => {
          const a = segment * ROWS + row,
            b = a + ROWS;
          return [a, a + 1, b, b, a + 1, b + 1];
        }),
      ).flat(2),
    );
    this.object = new THREE.Mesh(geometry, this.material());
    this.object.frustumCulled = false;
    this.object.renderOrder = 1;
  }
  private material() {
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    material.colorNode = this.paint();
    return material;
  }
  private paint() {
    return Fn(() => {
      const around = uv().x.toVar();
      const turn = around.mul(Math.PI * 2);
      // The line wanders a little, like embers that somebody has scattered.
      const wander = turn
        .mul(23)
        .sin()
        .mul(0.05)
        .add(turn.mul(57).sin().mul(0.03));
      const across = uv().y.sub(0.5).add(wander).abs().mul(2).toVar();
      const cell = vec2(
        around.mul(EMBERS_AROUND),
        uv().y.mul(EMBERS_ACROSS),
      ).toVar();
      const grain = cell.floor().toVar();
      const luck = hash(grain).toVar();
      // Every ember lies at another place of its cell and has another size.
      const shift = vec2(hash(grain.add(19)), hash(grain.add(43)))
        .sub(0.5)
        .mul(0.55);
      const size = hash(grain.add(71)).mul(0.7).add(0.75);
      const shape = cell.fract().sub(0.5).add(shift).length().mul(size);
      const cluster = turn
        .mul(CLUSTERS_AROUND)
        .sin()
        .mul(turn.mul(37).add(1.3).sin())
        .mul(0.5)
        .add(0.5);
      const density = across
        .smoothstep(float(0.05), float(0.55))
        .oneMinus()
        .mul(cluster.mul(0.4).add(0.42));
      const ember = density
        .step(luck)
        .mul(shape.smoothstep(float(0.12), float(0.3)).oneMinus());
      const breath = this.time
        .mul(luck.mul(1.6).add(0.7))
        .add(luck.mul(40))
        .sin()
        .mul(0.35)
        .add(0.75);
      const heat = mix(tint("#ff3a08"), tint("#ffae3a"), hash(grain.add(7)));
      const warmth = across.smoothstep(float(0), float(0.7)).oneMinus();
      const ash = across.smoothstep(float(0.25), float(1)).oneMinus();
      const glow = tint("#e2500f").mul(warmth.mul(0.35));
      const tone = mix(
        tint("#1a120d").add(glow),
        heat.mul(breath).mul(2.6),
        ember,
      );
      return vec4(tone, ember.max(ash.mul(0.5)));
    })() as unknown as Node<"vec4">;
  }
  update(radius: number, time: number) {
    this.time.value = time;
    this.object.visible = radius > 0;
    if (Math.abs(radius - this.drawnRadius) < REDRAW_STEP) return;
    this.drawnRadius = radius;
    this.lay(radius);
  }
  private lay(radius: number) {
    for (let i = 0; i < this.positions.count; i++) {
      const angle = (Math.floor(i / ROWS) / SEGMENTS) * Math.PI * 2;
      const across = (i % ROWS) / (ROWS - 1) - 0.5;
      const { x, z } = polar(radius + across * WIDTH, angle);
      this.positions.setXYZ(i, x, terrainHeight(x, z, this.seed) + LIFT, z);
    }
    this.positions.needsUpdate = true;
  }
}
