import * as THREE from "three";
import { NodeMaterial, type Node } from "three/webgpu";
import {
  Fn,
  cameraViewMatrix,
  diffuseColor,
  float,
  instanceIndex,
  mix,
  modelWorldMatrix,
  normalLocal,
  normalView,
  positionLocal,
  positionViewDirection,
  positionWorld,
  varyingProperty,
  vec4,
} from "three/tsl";
import { animalSize, layerCount } from "./animal-values";
import { CoatLighting } from "./coat-lighting";
import type { CoatStyle } from "./coat-style";
import { paintFur } from "./fur-surface";
import { shape } from "./geometry";
import { hairAt } from "./hair-shape";
import { paintSkin } from "./skin-surface";
import { skinnedBody } from "./skinning";
import { createSurface, type Surface } from "./surface-state";
type Vec3 = Node<"vec3">;
const LEAN_OF_TUFTS = 0.55;
/** Shadows are looked up this far above the skin, in metres. */
const SHADOW_HEIGHT = 0.004;
/** Layers above the skin wear fur, and the skin itself shows between them. */
abstract class CoatMaterial extends NodeMaterial {
  /** Direction of the hair in the world. */
  protected readonly strand = varyingProperty("vec3", "coatStrand") as Vec3;
  private painted: Surface | null = null;
  constructor(protected readonly style: CoatStyle) {
    super();
    this.lights = true;
  }
  /** Sets the shape of the vertex and the direction of its hair. */
  protected abstract placeVertex(): void;
  /** Fills the surface and returns the opacity. */
  protected abstract paint(surface: Surface): Node<"float">;
  setupPosition() {
    this.placeVertex();
    return positionLocal;
  }
  setupDiffuseColor() {
    const normal = normalView.normalize().toVar();
    const strand = this.strand
      .transformDirection(cameraViewMatrix)
      .normalize()
      .toVar();
    const tangent = strand
      .sub(normal.mul(strand.dot(normal)))
      .add(1e-6)
      .normalize();
    const surface = createSurface({ normal, strand, tangent });
    const alpha = this.paint(surface);
    leanTufts(surface);
    surface.edge.assign(
      normal.dot(positionViewDirection).abs().oneMinus().pow(1.6),
    );
    diffuseColor.assign(vec4(surface.albedo, alpha));
    this.painted = surface;
  }
  setupLightingModel() {
    return new CoatLighting(this.painted!);
  }
}
/** Every tuft leans its own way. This breaks the smooth shading into fur. */
function leanTufts({
  normal,
  filmNormal,
  strand,
  tuft,
  height,
  isHair,
}: Surface) {
  const smooth = filmNormal.toVar();
  const side = normal.cross(strand).add(1e-6).normalize();
  const lean = strand
    .mul(tuft.w.sub(0.5))
    .add(side.mul(tuft.z.sub(0.5)))
    .mul(LEAN_OF_TUFTS)
    .mul(height)
    .mul(isHair);
  normal.assign(normal.add(lean).normalize());
  filmNormal.assign(mix(smooth, normal, 0.25).normalize());
}
/** The skinned body, sunk a little where another skin takes over. */
const sinkingSkin = (style: CoatStyle) => {
  const body = skinnedBody();
  const { x: depth, y: end } = style.seam;
  const share = float(0.5)
    .sub(shape.w)
    .div(Math.max(0.5 - end, 1e-3))
    .saturate();
  body.position.subAssign(
    body.normal.mul(share.mul(share).mul(depth)).div(animalSize),
  );
  return body;
};
export class SkinMaterial extends CoatMaterial {
  constructor(style: CoatStyle) {
    super(style);
    this.castShadowPositionNode = Fn(() => sinkingSkin(style).position)();
  }
  protected placeVertex() {
    const { position, normal, comb } = sinkingSkin(this.style);
    positionLocal.assign(position);
    normalLocal.assign(normal);
    this.strand.assign(comb);
  }
  protected paint(surface: Surface) {
    paintSkin(surface, this.style);
    return float(1);
  }
}
export class FurMaterial extends CoatMaterial {
  /** x: height of the layer in the coat, y: opacity of the last, partial layer. */
  private readonly layer = varyingProperty("vec2", "coatLayer") as Node<"vec2">;
  private readonly root = varyingProperty("vec3", "coatRoot") as Vec3;
  constructor(style: CoatStyle) {
    super(style);
    this.transparent = true;
    this.depthWrite = true;
    this.side = THREE.FrontSide;
    this.receivedShadowPositionNode = mix(
      positionWorld,
      this.root,
      style.shadowAtRoot,
    );
  }
  protected placeVertex() {
    const { style } = this;
    const { position, normal, comb } = skinnedBody();
    const level = float(instanceIndex).add(1).div(layerCount).toVar();
    const height = level.min(1).toVar();
    const { offset, direction } = hairAt({
      normal,
      comb,
      length: shape.z.mul(style.furScale),
      height,
      raiseLength: style.raiseLength,
      wind: style.wind,
    });
    const shadowSpot = position.add(normal.mul(SHADOW_HEIGHT).div(animalSize));
    this.root.assign(modelWorldMatrix.mul(vec4(shadowSpot, 1)).xyz);
    this.layer.x.assign(height);
    this.layer.y.assign(level.sub(1).mul(layerCount).oneMinus().saturate());
    this.strand.assign(direction);
    positionLocal.assign(position.add(offset.div(animalSize)));
    normalLocal.assign(normal);
  }
  protected paint(surface: Surface) {
    return paintFur(
      surface,
      {
        height: this.layer.x,
        hairLength: shape.z.mul(this.style.furScale),
        fade: this.layer.y,
      },
      this.style,
    );
  }
}
