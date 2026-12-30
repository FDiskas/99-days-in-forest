import * as THREE from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, float, mix, positionLocal, uniform, vec2, vec3 } from "three/tsl";
import type { Atmosphere } from "./atmosphere";
import { daylight } from "./materials";
import { beforeToneMapping } from "./tone";
type Vec2Node = Node<"vec2">;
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
export class SkyView {
  private readonly horizon = uniform(new THREE.Color("#b5cad8"));
  private readonly zenith = uniform(new THREE.Color("#7198be"));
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
        .mul(0.7);
      return beforeToneMapping(mix(gradient, vec3(0.72, 0.75, 0.75), cover));
    })();
  }
  update(position: THREE.Vector3, { sky, zenith }: Atmosphere) {
    this.mesh.position.copy(position);
    this.horizon.value.copy(sky);
    this.zenith.value.copy(zenith);
  }
}
