import type { Node } from "three/webgpu";
import { If, Loop, float, fwidth, mix, vec2, vec4 } from "three/tsl";
import { hash12, hash22, rising } from "./noise";
type Float = Node<"float">;
type Vec3 = Node<"vec3">;
type StrandInput = {
  position: Vec3;
  normal: Vec3;
  height: Float;
  hairLength: Float;
  strandDensity: number;
  clumpDensity: number;
  clumpLength: { x: number; y: number };
};
/** Hairs grow on a grid of the plane that the resting skin faces most. */
function flatten(position: Vec3, normal: Vec3) {
  const facing = normal.abs().toVar();
  const uv = position.xy.toVar();
  const plane = float(2).toVar();
  If(facing.x.greaterThan(facing.y).and(facing.x.greaterThan(facing.z)), () => {
    uv.assign(position.yz);
    plane.assign(0);
  }).ElseIf(facing.y.greaterThan(facing.z), () => {
    uv.assign(position.xz);
    plane.assign(1);
  });
  return { uv, plane };
}
/** Coverage of the hairs at one height of the coat. Hairs lean together into tufts. */
export function growStrands(input: StrandInput) {
  const { height: h, hairLength } = input;
  const { uv, plane } = flatten(input.position, input.normal);
  const density = mix(1.3, 1, rising(hairLength, 0.004, 0.014)).mul(
    input.strandDensity,
  );
  const tuftsPerMetre = mix(300, 118, rising(hairLength, 0.004, 0.03)).mul(
    input.clumpDensity,
  );
  const { x: shortest, y: full } = input.clumpLength;
  const clumping = rising(hairLength, shortest, full).toVar();
  const at = uv.mul(tuftsPerMetre).toVar();
  const corner = at.floor().sub(1).toVar();
  const nearest = float(1e9).toVar();
  const center = at.toVar();
  const cell = corner.toVar();
  Loop(
    { start: 0, end: 3 },
    { start: 0, end: 3 },
    ({ i, j }: { i: Node<"int">; j: Node<"int"> }) => {
      const id = corner.add(vec2(float(i), float(j))).toVar();
      const middle = hash22(id.add(plane.mul(57.3)))
        .sub(0.5)
        .mul(0.9)
        .add(id)
        .add(0.5)
        .toVar();
      const gap = at.sub(middle).toVar();
      const squared = gap.dot(gap).toVar();
      If(squared.lessThan(nearest), () => {
        nearest.assign(squared);
        center.assign(middle);
        cell.assign(id);
      });
    },
  );
  const tuftKey = cell.add(plane.mul(57.3)).toVar();
  /** Four random numbers of the tuft: length, edge, shade and lean. */
  const tuft = mix(
    vec4(0.5),
    vec4(hash22(tuftKey.add(11.3)), hash22(tuftKey.add(23.9))),
    clumping,
  ).toVar();
  const tuftLength = mix(0.6, 1.12, tuft.x).toVar();
  const pull = h.pow(1.35).mul(clumping).mul(0.7);
  const root = at
    .sub(center)
    .div(pull.oneMinus().max(0.25))
    .add(center)
    .toVar();
  const fromCenter = root.distance(center).toVar();
  const strandAt = root.div(tuftsPerMetre).mul(density).toVar();
  const strandKey = strandAt.floor().add(plane.mul(131.7)).toVar();
  const jitter = hash22(strandKey).sub(0.5).mul(0.5);
  const random = hash12(strandKey.add(7.1)).toVar();
  const strandLength = mix(0.55, 1, hash12(strandKey.add(3.3))).mul(tuftLength);
  const share = h.div(strandLength).toVar();
  const radius = share.mul(share).min(1).mul(-0.8).add(1).mul(0.5).toVar();
  const distance = strandAt.fract().sub(0.5).sub(jitter).length().toVar();
  const soft = fwidth(distance).mul(0.9).add(0.015).toVar();
  const sharp = share
    .greaterThan(1)
    .select(
      float(0),
      distance.smoothstep(radius.sub(soft), radius.add(soft)).oneMinus(),
    );
  // Hairs smaller than a pixel are replaced by their mean coverage.
  const mean = tuftLength
    .sub(h)
    .div(tuftLength.mul(0.5))
    .saturate()
    .mul(h.mul(h).mul(-0.7).add(1))
    .mul(Math.PI * 0.25 * 0.9);
  const pixel = fwidth(strandAt).length();
  const coverage = mix(sharp, mean, rising(pixel, 0.45, 1.4));
  const edge = fwidth(fromCenter).mul(0.8).add(0.03).toVar();
  const tuftFootprint = mix(
    1,
    fromCenter.smoothstep(float(0.56).sub(edge), edge.add(0.56)).oneMinus(),
    clumping,
  );
  const cellPixels = fwidth(at);
  const inTuft = mix(
    tuftFootprint,
    0.8,
    rising(cellPixels.x.add(cellPixels.y), 0.5, 1.5),
  ).toVar();
  return {
    coverage: coverage.mul(inTuft).toVar(),
    random,
    tuft,
    fromCenter,
    clumping,
    inTuft,
  };
}
