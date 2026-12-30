import type { Node } from "three/webgpu";
import {
  Discard,
  If,
  fwidth,
  mix,
  positionViewDirection,
  vec3,
} from "three/tsl";
import { layerCount } from "./animal-values";
import type { CoatStyle } from "./coat-style";
import {
  surface as grain,
  restNormal,
  restPosition,
  shape,
  tint,
} from "./geometry";
import { falling, luminance, rising } from "./noise";
import { growStrands } from "./strands";
import type { Surface } from "./surface-state";
type Float = Node<"float">;
const SHORTEST_HAIR = 0.0006;
const FAINTEST = 0.02;
const FUR_ID_LIMIT = 0.5;
type Layer = { height: Float; hairLength: Float; fade: Float };
type Strands = ReturnType<typeof growStrands>;
/** Fine hairs between the strands, as thick at every number of layers and from every side. */
function fillUndercoat(
  strands: Strands,
  { height, facing }: { height: Float; facing: Float },
  style: CoatStyle,
) {
  const depth = falling(height, 0.9, 0.3)
    .mul(style.undercoat)
    .mul(mix(1, strands.inTuft, strands.clumping.mul(0.6)));
  const fill = depth
    .div(layerCount.max(1).mul(facing.max(0.2)))
    .negate()
    .exp()
    .oneMinus()
    .toVar();
  const gaps = strands.coverage.oneMinus().toVar();
  const alpha = gaps.mul(fill.oneMinus()).oneMinus().toVar();
  return {
    alpha,
    /** Share of the undercoat in the opacity of this point. */
    haze: gaps.mul(fill).div(alpha.max(1e-4)).toVar(),
  };
}
/** One layer of the fur: strands, tufts and undercoat at one height. Returns the opacity. */
export function paintFur(surface: Surface, layer: Layer, style: CoatStyle) {
  const { height: h, hairLength } = layer;
  const markWidth = fwidth(shape.y).max(0.0007).toVar();
  Discard(
    hairLength.lessThan(SHORTEST_HAIR).or(tint.a.greaterThan(FUR_ID_LIMIT)),
  );
  const strands = growStrands({
    position: restPosition,
    normal: restNormal,
    height: h,
    hairLength,
    strandDensity: style.strandDensity,
    clumpDensity: style.clumpDensity,
    clumpLength: style.clumpLength,
  });
  strands.coverage.mulAssign(rising(h, 0.85, 1).mul(-0.5).add(1));
  const facing = surface.normal.dot(positionViewDirection).abs().toVar();
  const coat = fillUndercoat(strands, { height: h, facing }, style);
  // Two skins overlap at a seam. Each gives its share, so both together make one coat.
  const alpha = coat.alpha
    .oneMinus()
    .max(1e-4)
    .pow(shape.w)
    .oneMinus()
    .mul(shape.w.greaterThan(1e-4).select(1, 0))
    .mul(layer.fade)
    .toVar();
  Discard(alpha.lessThan(FAINTEST));
  const { random, tuft } = strands;
  const ragged = random
    .sub(0.5)
    .mul(0.0036)
    .add(tuft.y.sub(0.5).mul(0.0042))
    .mul(0.08);
  const mark = shape.y
    .add(ragged)
    .smoothstep(markWidth.negate(), markWidth)
    .oneMinus();
  const albedo = mix(tint.rgb, style.markColor, mark).toVar();
  albedo.mulAssign(
    random
      .mul(0.4)
      .add(0.8)
      .mul(mix(0.86, 1.12, tuft.z)),
  );
  const bandHeight = random.sub(0.5).mul(0.16).add(0.74);
  const band = falling(h.sub(bandHeight).abs(), 0.14, 0.02)
    .mul(random.mul(7.3).fract().step(0.35).oneMinus())
    .mul(grain.z.max(0));
  albedo.assign(
    mix(albedo, albedo.mul(0.12).add(vec3(0.006, 0.005, 0.004)), band),
  );
  const paleRoot = mix(albedo, vec3(luminance(albedo).mul(1.35)), 0.6);
  albedo.assign(mix(albedo, paleRoot, grain.w.mul(falling(h, 0.5, 0.1))));
  const rootShade = mix(0.42, 1.08, h.pow(0.55)).toVar();
  albedo.mulAssign(rootShade);
  surface.albedo.assign(albedo);
  surface.height.assign(h);
  surface.random.assign(random);
  surface.tuft.assign(tuft);
  surface.occlusion.assign(
    mix(0.3, 1, h.pow(0.7)).mul(
      mix(
        1,
        0.7,
        rising(strands.fromCenter, 0.22, 0.56)
          .mul(h.oneMinus())
          .mul(strands.clumping),
      ),
    ),
  );
  If(coat.haze.greaterThan(0), () => {
    const shade = rootShade.mul(surface.occlusion).max(1e-3);
    const deep = mix(
      1,
      shade.reciprocal().mul(0.32).clamp(0.3, 1),
      rising(facing, 0.2, 0.7),
    );
    surface.gain.assign(mix(1, deep, coat.haze));
  });
  return alpha;
}
