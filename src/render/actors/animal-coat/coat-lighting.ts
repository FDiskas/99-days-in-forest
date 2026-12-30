import {
  LightingModel,
  type HemisphereLightNode,
  type Node,
  type NodeBuilder,
} from "three/webgpu";
import {
  If,
  cameraViewMatrix,
  float,
  mix,
  positionViewDirection,
  vec3,
} from "three/tsl";
import { luminance, rising } from "./noise";
import type { Surface } from "./surface-state";
type Float = Node<"float">;
type Vec3 = Node<"vec3">;
type DirectLight = {
  lightDirection: Vec3;
  lightColor: Vec3;
  lightNode: {
    light?: { isDirectionalLight?: boolean };
    baseColorNode?: Vec3 | null;
    shadowNode?: Float | null;
  };
};
type LightingBuilder = NodeBuilder & {
  context: { outgoingLight: { assign(color: Vec3): void } };
  lightsNode: { getLightNodes(builder: NodeBuilder): object[] };
};
type Beam = {
  towards: Vec3;
  color: Vec3;
  shadow: Float;
  facing: Float;
  half: Vec3;
  wrapped: Float;
};
const colorSum = () => vec3(0).toVar();
const lightSum = () => float(0).toVar();
type ColorSum = ReturnType<typeof colorSum>;
type LightSum = ReturnType<typeof lightSum>;
const PER_PI = 1 / Math.PI;
/** Fill light from the camera side. It keeps the shaded side of the coat readable. */
const FILL = 0.45;
const fresnel = (f0: Vec3, cosine: Float) =>
  f0.add(f0.oneMinus().mul(cosine.saturate().oneMinus().pow(5)));
/** Length of the part of a unit vector that is square to the strand. */
const across = (along: Float) => along.mul(along).oneMinus().max(0).sqrt();
type SkyLight = HemisphereLightNode & { colorNode: Vec3 };
const isHemisphere = (node: object): node is SkyLight =>
  "groundColorNode" in node;
/** The shadow of the sun is needed apart, because fur glows through a part of it. */
function splitShadow({ lightColor, lightNode }: DirectLight) {
  const { light, baseColorNode, shadowNode } = lightNode;
  const isSplit = light?.isDirectionalLight && baseColorNode && shadowNode;
  return isSplit
    ? { color: baseColorNode, shadow: float(shadowNode) }
    : { color: lightColor, shadow: float(1) };
}
/** Light on hair (two Kajiya-Kay lobes) and on skin, nose leather and claws. */
export class CoatLighting extends LightingModel {
  private readonly view = positionViewDirection as Vec3;
  /** Sums over all lights. They are shader variables of the build in progress. */
  private sunlit!: ColorSum;
  private lit!: LightSum;
  private total!: LightSum;
  private sum!: ColorSum;
  constructor(private readonly surface: Surface) {
    super();
  }
  start(builder: NodeBuilder) {
    this.sunlit = colorSum();
    this.lit = lightSum();
    this.total = lightSum();
    this.sum = colorSum();
    super.start(builder);
  }
  direct(data: unknown) {
    const { surface, view } = this;
    const { lightDirection } = data as DirectLight;
    const split = splitShadow(data as DirectLight);
    const towards = lightDirection.toVar();
    const color = split.color.mul(PER_PI).toVar();
    const shadow = split.shadow.toVar();
    const facing = surface.normal.dot(towards).toVar();
    const half = towards.add(view).normalize().toVar();
    const wrapped = facing.add(0.4).div(1.4).saturate().toVar();
    const weight = luminance(color).toVar();
    this.total.addAssign(weight);
    this.lit.addAssign(weight.mul(wrapped).mul(shadow));
    const beam = { towards, color, shadow, facing, half, wrapped };
    If(surface.isHair.greaterThan(0.5), () => this.lightHair(beam)).Else(() =>
      this.lightSkin(beam),
    );
  }
  indirect(builder: NodeBuilder) {
    const { surface, view } = this;
    const { normal, albedo } = surface;
    const ambient = vec3(0).toVar();
    const reflected = vec3(0).toVar();
    const everywhere = vec3(0).toVar();
    const mirror = view.negate().reflect(normal).toVar();
    const lights = (builder as LightingBuilder).lightsNode;
    for (const node of lights.getLightNodes(builder).filter(isHemisphere)) {
      const sky = node.colorNode;
      const ground = node.groundColorNode as unknown as Vec3;
      const up = (node.lightDirectionNode as Vec3)
        .transformDirection(cameraViewMatrix)
        .toVar();
      ambient.addAssign(mix(ground, sky, normal.dot(up).mul(0.5).add(0.5)));
      reflected.addAssign(mix(ground, sky, rising(mirror.dot(up), -0.3, 0.3)));
      everywhere.addAssign(sky.add(ground));
    }
    const litShare = this.lit.div(this.total.max(1e-6));
    const fill = everywhere
      .mul(FILL)
      .mul(normal.dot(view).mul(0.6).add(0.4).saturate())
      .mul(litShare.oneMinus());
    const hair = albedo
      .mul(ambient.mul(surface.occlusion.pow(0.75)).add(fill))
      .mul(PER_PI);
    const gloss = surface.roughness.oneMinus().pow(2);
    const sheen = fresnel(surface.reflectance, normal.dot(view).max(0))
      .mul(gloss)
      .add(
        fresnel(vec3(0.04), surface.filmNormal.dot(view).max(0)).mul(
          surface.film,
        ),
      );
    const skin = albedo
      .mul(ambient.add(fill))
      .add(reflected.mul(sheen))
      .mul(surface.ambientOcclusion)
      .mul(PER_PI);
    this.sum.assign(
      surface.isHair
        .greaterThan(0.5)
        .select(hair, skin)
        .add(this.sunlit)
        .mul(surface.gain)
        .max(0),
    );
  }
  finish(builder: NodeBuilder) {
    (builder as LightingBuilder).context.outgoingLight.assign(this.sum);
  }
  private lightHair(beam: Beam) {
    const { surface, view } = this;
    const { towards, color, shadow, facing, half, wrapped } = beam;
    const { normal, strand, height, albedo, occlusion } = surface;
    const diffuse = wrapped.mul(
      mix(1, across(strand.dot(towards)).mul(0.45).add(0.55), 0.6),
    );
    const selfShadow = mix(
      rising(facing, -0.25, 0.55),
      1,
      height.mul(0.85).add(0.15),
    );
    const tilt = surface.random.sub(0.5).mul(0.25);
    const lobe = (lean: number, sharpness: number) =>
      across(
        strand
          .add(normal.mul(tilt.add(lean)))
          .normalize()
          .dot(half),
      ).pow(sharpness);
    const shine = vec3(0.035)
      .mul(lobe(-0.08, 110))
      .add(albedo.mul(0.4).mul(lobe(0.14, 26)))
      .mul(rising(normal.dot(half), 0, 0.6))
      .mul(rising(facing, -0.1, 0.35))
      .mul(occlusion);
    const backlight = towards.negate().dot(view).saturate().pow(2.5);
    const glow = albedo
      .add(0.04)
      .mul(backlight)
      .mul(surface.edge)
      .mul(3.2)
      .mul(height.mul(0.75).add(0.25));
    this.sunlit.addAssign(
      albedo
        .mul(diffuse)
        .mul(selfShadow)
        .mul(occlusion)
        .add(shine)
        .mul(shadow)
        .add(glow.mul(mix(0.35, 1, shadow)))
        .mul(color),
    );
  }
  private lightSkin(beam: Beam) {
    const { surface, view } = this;
    const { towards, color, shadow, facing, half } = beam;
    const { albedo, wrap, scatter } = surface;
    const front = facing.max(0).toVar();
    const soft = facing.add(wrap).div(wrap.add(1)).saturate().div(wrap.add(1));
    const diffuse = albedo.mul(
      scatter.mul(soft.sub(front).max(0)).mul(2).add(front),
    );
    const power = surface.roughness.oneMinus().mul(12).add(1).exp2().toVar();
    const viewHalf = view.dot(half).max(0).toVar();
    const mirror = fresnel(surface.reflectance, viewHalf).toVar();
    const shine = mirror
      .mul(power.add(2).div(8))
      .mul(surface.normal.dot(half).max(0).pow(power))
      .mul(front)
      .toVar();
    const grain = power.mul(0.5).add(8).toVar();
    shine.addAssign(
      mirror
        .mul(surface.anisotropy)
        .mul(grain.add(2).div(8))
        .mul(across(surface.tangent.dot(half)).pow(grain))
        .mul(rising(facing, -0.1, 0.3)),
    );
    shine.addAssign(
      fresnel(vec3(0.04), viewHalf)
        .mul(surface.film)
        .mul(802 / 8)
        .mul(surface.filmNormal.dot(half).max(0).pow(800))
        .mul(surface.filmNormal.dot(towards).max(0)),
    );
    const through = towards
      .negate()
      .dot(view)
      .saturate()
      .pow(3)
      .mul(surface.translucency);
    this.sunlit.addAssign(
      diffuse
        .add(shine)
        .mul(shadow)
        .add(
          albedo
            .mul(scatter)
            .mul(through)
            .mul(mix(0.3, 1, shadow)),
        )
        .mul(color),
    );
  }
}
