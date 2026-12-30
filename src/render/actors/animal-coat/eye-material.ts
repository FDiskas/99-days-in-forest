import * as THREE from "three";
import { MeshPhysicalNodeMaterial, type Node } from "three/webgpu";
import {
  Fn,
  If,
  cameraPosition,
  float,
  fwidth,
  mix,
  modelWorldMatrixInverse,
  property,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { restPosition } from "./geometry";
import { falling, rising, valueNoise } from "./noise";
import { attachedBody, type EyeFrame, type EyeUniforms } from "./wardrobe";
/**
 * Eyes of procedural-animals (MIT) for node materials: an iris behind a refracting
 * cornea, and lids that are drawn on the eyeball and stay fixed to the head.
 */
type Float = Node<"float">;
type Vec2 = Node<"vec2">;
type Vec3 = Node<"vec3">;
type Frame = { object?: THREE.Object3D | null };
const CORNEA_REFRACTION = 1 / 1.376;
const PUPIL_COLOR = 0.0025;
/** The upper lid does most of the closing. */
const UPPER_LID_SHARE = 0.85;
const socketMatrix = new THREE.Matrix4();
const perObject = <T>(node: unknown, read: (object: THREE.Object3D) => T) =>
  (
    node as { onObjectUpdate(callback: (frame: Frame) => T): unknown }
  ).onObjectUpdate(({ object }) => read(object!));
const ofEyes = (read: (eyes: EyeUniforms) => number) =>
  perObject(uniform(0), (eye) => read(attachedBody(eye).eyeUniforms)) as Float;
const ofFrame = (read: (frame: EyeFrame) => number) =>
  perObject(uniform(0), (eye) => read(eye.userData.own)) as Float;
const values = {
  pupil: /*@__PURE__*/ ofEyes((eyes) => eyes.uPupil.value),
  blink: /*@__PURE__*/ ofEyes((eyes) => eyes.uBlink.value),
  irisDepth: /*@__PURE__*/ ofFrame((eye) => eye.uIrisZ.value),
  irisRadius: /*@__PURE__*/ ofFrame((eye) => eye.uIrisR.value),
  lensRadius: /*@__PURE__*/ ofFrame((eye) => eye.uLensR.value),
  lensGap: /*@__PURE__*/ ofFrame((eye) => eye.uLensD.value),
  lensOffset: /*@__PURE__*/ ofFrame((eye) => eye.uLensOff.value),
  lidTravel: /*@__PURE__*/ ofFrame((eye) => eye.uLidTravel.value),
};
/** From the turning eyeball to the socket. Both live in the space of the library. */
const toSocket = /*@__PURE__*/ perObject(uniform(new THREE.Matrix4()), (eye) =>
  socketMatrix.multiplyMatrices(
    (eye.userData.own as EyeFrame).uSocketInv.value,
    eye.matrix,
  ),
) as Node<"mat4">;
const constant = ({ r, g, b }: THREE.Color) => vec3(r, g, b);
const irisNoise = (angle: Float, shape: [Float, number, number, number]) => {
  const [radius, around, outwards, shift] = shape;
  return valueNoise(
    vec3(
      angle.cos().mul(around).add(shift),
      angle.sin().mul(around).sub(shift),
      radius.mul(outwards),
    ),
  );
};
function paintIris(at: Vec2, eyes: EyeUniforms) {
  const inner = constant(eyes.uIrisIn.value);
  const flat = at.div(values.irisRadius).toVar();
  const radius = flat.length().toVar();
  const angle = at.y.atan(at.x).toVar();
  const noise = (around: number, outwards: number, shift: number) =>
    irisNoise(angle, [radius, around, outwards, shift]);
  const fibres = noise(24, 2.5, 0)
    .mul(0.5)
    .add(noise(9, 1.2, 7.3).mul(0.3))
    .add(noise(55, 5, 3.1).mul(0.2))
    .toVar();
  const collarette = irisNoise(angle, [float(0), 3, 0, 1.7])
    .sub(0.5)
    .mul(0.06)
    .add(0.53);
  const ring = falling(radius.sub(collarette).abs(), 0.045, 0);
  const crypt = rising(noise(14, 7, 9.1), 0.64, 0.8)
    .mul(rising(radius, 0.5, 0.62))
    .mul(falling(radius, 0.93, 0.84));
  const color = mix(
    inner,
    constant(eyes.uIrisMid.value),
    rising(radius, 0.36, 0.62),
  ).toVar();
  const lightFibres = fibres
    .mul(0.65)
    .mul(rising(radius, 0.42, 0.66))
    .mul(falling(radius, 0.94, 0.8));
  color.assign(mix(color, constant(eyes.uIrisHi.value), lightFibres));
  color.assign(
    mix(color, constant(eyes.uIrisOut.value), rising(radius, 0.78, 0.96)),
  );
  color.mulAssign(fibres.mul(0.56).add(0.72));
  color.assign(mix(color, color.mul(1.3).add(0.015), ring.mul(0.55)));
  color.mulAssign(crypt.mul(-0.5).add(1));
  color.mulAssign(mix(1, eyes.uLimbus.value, rising(radius, 0.9, 1)));
  const fromPupil = radius.sub(values.pupil).toVar();
  color.assign(
    mix(color, inner.mul(0.3).add(0.004), falling(fromPupil, 0.08, 0.01)),
  );
  const soft = fwidth(fromPupil).add(0.004).toVar();
  return mix(
    vec3(PUPIL_COLOR),
    color,
    fromPupil.smoothstep(soft.negate(), soft),
  );
}
/** Distance to the edge of the lids in metres, less than 0 on the open eye. */
function lidDistances(at: Vec3) {
  const closing = values.blink.mul(values.lidTravel);
  const lens = (shift: Float) =>
    at.xy.add(vec2(0, shift)).length().sub(values.lensRadius);
  const upper = lens(values.lensGap.add(closing.mul(UPPER_LID_SHARE))).toVar();
  const lower = lens(
    values.lensGap.add(closing.mul(1 - UPPER_LID_SHARE)).negate(),
  );
  return { edge: upper.max(lower).toVar(), upper };
}
function paintLid(at: Vec3, edge: Float, eyes: EyeUniforms) {
  const hairs = valueNoise(vec3(at.x.mul(2600), at.y.mul(650), 3.7))
    .mul(valueNoise(vec3(at.x.mul(900), at.y.mul(260), 9.1)))
    .mul(0.4)
    .add(0.8);
  const fold = rising(at.y, 0, 0.004).mul(-0.25).add(1);
  const margin = falling(edge, 0.0014, 0.0003);
  return constant(eyes.uLidColor.value)
    .mul(hairs)
    .mul(fold)
    .mul(mix(1, 0.06, margin));
}
export type EyeStyle = { eyes: EyeUniforms; cornea: number };
/** One material serves both eyes of every animal of a look. */
export function createEyeMaterial({ eyes, cornea }: EyeStyle) {
  const material = new MeshPhysicalNodeMaterial({ specularIntensity: 0.2 });
  const lidCover = property("float", "eyeLidCover");
  const camera = varying(
    modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz,
  );
  material.colorNode = Fn(() => {
    const at = varying(restPosition).toVar();
    const view = at.sub(camera).normalize();
    const ray = view.refract(at.normalize(), CORNEA_REFRACTION).toVar();
    const depth = values.irisDepth.sub(at.z).div(ray.z.min(-0.05)).max(0);
    const iris = paintIris(at.xy.add(ray.xy.mul(depth)), eyes);
    const onCornea = at.z.smoothstep(
      values.irisDepth.sub(0.00035),
      values.irisDepth.add(0.00035),
    );
    const white = constant(eyes.uSclera.value).mul(
      rising(at.z, -0.002, 0.006).mul(0.45).add(0.55),
    );
    const color = mix(white, iris, onCornea).toVar();
    const socket = toSocket.mul(vec4(at, 1)).xyz.toVar();
    socket.y.subAssign(values.lensOffset);
    const { edge, upper } = lidDistances(socket);
    lidCover.assign(rising(edge, -0.00015, 0.00015));
    const rim = falling(edge, 0, -0.003);
    const lidShadow = rising(upper, -0.0075, -0.0004);
    color.mulAssign(mix(0.55, 1, rim).mul(lidShadow.mul(-0.7).add(1)));
    If(lidCover.greaterThan(0), () => {
      color.assign(mix(color, paintLid(socket, edge, eyes), lidCover));
    });
    return color;
  })();
  material.roughnessNode = mix(0.6, 0.78, lidCover);
  material.clearcoatNode = lidCover.oneMinus().mul(cornea);
  material.clearcoatRoughnessNode = float(0.03);
  return material;
}
