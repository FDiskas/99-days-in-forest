import * as THREE from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, float, mix, positionLocal, uniform, vec2, vec3 } from "three/tsl";
import { MOON_DIRECTION, type Atmosphere } from "./atmosphere";
import { daylight } from "./materials";
import { beforeToneMapping } from "./tone";
type Vec2Node = Node<"vec2">;
/** Radians. About six times the real moon, so that it is easy to find between the trees. */
const MOON_RADIUS = 0.03;
const MOON_EDGE = 0.04;
const MOON_COLOR = vec3(0.86, 0.89, 0.92);
const HALO_COLOR = vec3(0.42, 0.55, 0.75);
const MOON_RIGHT = new THREE.Vector3(0, 1, 0).cross(MOON_DIRECTION).normalize();
const MOON_UP = MOON_DIRECTION.clone().cross(MOON_RIGHT);
const hash = /*@__PURE__*/ Fn(([p]: [Vec2Node]) =>
  p.dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract(),
);
const noise = /*@__PURE__*/ Fn(([p]: [Vec2Node]) => {
  const cell = p.floor().toVar();
  const f = p.fract().toVar();
  const u = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  const corner = (x: number, y: number) => hash(cell.add(vec2(x, y)));
  return mix(
    mix(corner(0, 0), corner(1, 0), u.x),
    mix(corner(0, 1), corner(1, 1), u.x),
    u.y,
  );
});
/** Adds the moon with dark seas and a soft halo to the colour of the sky behind it. */
const withMoon = /*@__PURE__*/ Fn(
  ([sky, direction, strength]: [Node<"vec3">, Node<"vec3">, Node<"float">]) => {
    const radii = direction
      .sub(uniform(MOON_DIRECTION))
      .length()
      .div(MOON_RADIUS)
      .toVar();
    const face = vec2(
      direction.dot(uniform(MOON_RIGHT)),
      direction.dot(uniform(MOON_UP)),
    ).div(MOON_RADIUS);
    const seas = noise(face.mul(1.7).add(7.3))
      .mul(0.7)
      .add(noise(face.mul(4.5).add(2.1)).mul(0.3))
      .smoothstep(float(0.42), float(0.7));
    const surface = MOON_COLOR.mul(seas.mul(0.32).oneMinus());
    const disc = radii
      .smoothstep(float(1 - MOON_EDGE), float(1 + MOON_EDGE))
      .oneMinus();
    const halo = radii
      .mul(-0.55)
      .exp()
      .mul(0.45)
      .add(radii.mul(-0.12).exp().mul(0.1));
    const glowing = sky.add(HALO_COLOR.mul(halo).mul(strength));
    return mix(glowing, surface, disc.mul(strength));
  },
);
export class SkyView {
  private readonly horizon = uniform(new THREE.Color("#b5cad8"));
  private readonly zenith = uniform(new THREE.Color("#7198be"));
  private readonly moonlight = uniform(0);
  private readonly storm = uniform(0);
  private readonly mesh: THREE.Mesh;
  constructor(scene: THREE.Scene) {
    const material = new MeshBasicNodeMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    material.colorNode = this.paint();
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 20), material);
    this.mesh.renderOrder = -100;
    scene.add(this.mesh);
  }
  private paint() {
    return Fn(() => {
      const direction = positionLocal.normalize().toVar();
      const height = direction.y.max(0).toVar();
      const gradient = mix(this.horizon, this.zenith, height.pow(0.6));
      const p = direction.xz.div(height.max(0.17)).mul(0.85).toVar();
      const clouds = noise(p.mul(2))
        .mul(0.65)
        .add(noise(p.mul(5)).mul(0.25))
        .add(noise(p.mul(12)).mul(0.1));
      const cover = clouds
        .smoothstep(float(0.36), float(0.72))
        .mul(height.smoothstep(float(0.03), float(0.4)))
        .mul(daylight)
        .mul(this.storm.mul(0.35).oneMinus())
        .mul(0.7);
      const cloudColor = mix(
        vec3(0.72, 0.75, 0.75),
        vec3(0.2, 0.23, 0.26),
        this.storm,
      );
      const clouded = mix(gradient, cloudColor, cover);
      return beforeToneMapping(withMoon(clouded, direction, this.moonlight));
    })();
  }
  update(
    position: THREE.Vector3,
    { sky, zenith, darkness, storm }: Atmosphere,
  ) {
    this.mesh.position.copy(position);
    this.horizon.value.copy(sky);
    this.zenith.value.copy(zenith);
    this.moonlight.value = darkness * (1 - 0.9 * storm);
    this.storm.value = storm;
  }
}
