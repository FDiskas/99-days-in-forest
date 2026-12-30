import type { Node } from "three/webgpu";
import {
  Discard,
  If,
  Loop,
  float,
  fwidth,
  int,
  mix,
  vec3,
  vec4,
} from "three/tsl";
import { bareTone, hasLayers, paintsEyes } from "./animal-values";
import type { CoatStyle } from "./coat-style";
import {
  comb,
  restNormal,
  restPosition,
  shape,
  surface as grain,
  tint,
} from "./geometry";
import { falling, hash13, hash33, rising, streak, valueNoise } from "./noise";
import type { Surface } from "./surface-state";
type Float = Node<"float">;
type Vec3 = Node<"vec3">;
/** Numbers of the surfaces in the library's data. */
const NOSE = 1;
const DARK_SKIN = 2;
const MOUTH = 3;
const BARE_SKIN = 4;
const LEATHER_CELL = 0.0007;
const PORE_CELL = 0.0009;
const CLAW_GROOVE = 0.0006;
const SHADE_UNDER_FUR = 0.32;
type Rest = {
  position: Vec3;
  normal: Vec3;
  along: Vec3;
  side: Vec3;
  mark: Float;
  /** 1 while a detail of this frequency is larger than a pixel. */
  visible: (frequency: number) => Float;
};
/** Result of a surface: a push of the normal along the hair and to its side. */
type Bump = ReturnType<typeof createBump>;
const createBump = () => vec3(0).toVar();
function restFrame(): Omit<Rest, "mark"> {
  const position = restPosition;
  const pixel = fwidth(position).length().toVar();
  const normal = restNormal.normalize().toVar();
  const lie = comb.sub(normal.mul(comb.dot(normal))).toVar();
  const along = lie
    .dot(lie)
    .greaterThan(1e-10)
    .select(lie, normal.cross(vec3(0.31, 0.83, 0.47)))
    .normalize()
    .toVar();
  return {
    position,
    normal,
    along,
    side: normal.cross(along).toVar(),
    visible: (frequency) => falling(pixel.mul(frequency), 0.9, 0.35),
  };
}
/** Fur without layers. Streaks along the hair make the bare body read as fur. */
function paintStreaks(surface: Surface, rest: Rest, bump: Bump) {
  const { position, along, visible } = rest;
  const strand = streak(position, along, float(1200), float(8)).toVar();
  const lock = streak(position.add(3.7), along, float(450), float(5)).toVar();
  const tuft = streak(position.add(9.2), along, float(140), float(3)).toVar();
  const near = visible(1200).toVar();
  const middle = visible(450).toVar();
  const { albedo } = surface;
  surface.random.assign(mix(0.5, strand, near));
  albedo.mulAssign(bareTone);
  albedo.mulAssign(mix(1, strand.mul(0.76).add(0.62), near));
  albedo.mulAssign(mix(1, lock.mul(0.56).add(0.72), middle));
  albedo.mulAssign(mix(1, tuft.mul(0.4).add(0.8), visible(140)));
  albedo.mulAssign(
    rising(lock, 0.5, 0.75).mul(0.6).mul(grain.z).mul(middle).oneMinus(),
  );
  surface.occlusion.assign(0.8);
  surface.height.assign(0.6);
  surface.tuft.assign(vec4(tuft, lock, 0.5, lock));
  bump.y.assign(lock.sub(0.5).mul(0.6).add(tuft.sub(0.5).mul(0.5)).mul(middle));
}
/** Nose and pads: small cobbles with dark creases. */
function paintNose(
  surface: Surface,
  { rest, style }: { rest: Rest; style: CoatStyle },
  bump: Bump,
) {
  const at = rest.position.div(LEATHER_CELL).toVar();
  const corner = at.floor().toVar();
  const nearest = float(9).toVar();
  const second = float(9).toVar();
  const towards = vec3(0).toVar();
  Loop(27, ({ i }: { i: Node<"int"> }) => {
    const index = int(i);
    const cell = corner
      .add(
        vec3(
          float(index.mod(3)),
          float(index.div(3).mod(3)),
          float(index.div(9)),
        ),
      )
      .sub(1)
      .toVar();
    const gap = at.sub(cell).sub(hash33(cell)).toVar();
    gap.subAssign(rest.normal.mul(gap.dot(rest.normal).mul(0.7)));
    const distance = gap.length().toVar();
    If(distance.lessThan(nearest), () => {
      second.assign(nearest);
      nearest.assign(distance);
      towards.assign(gap);
    }).ElseIf(distance.lessThan(second), () => {
      second.assign(distance);
    });
  });
  const near = rest.visible(1 / LEATHER_CELL).toVar();
  const crease = falling(second.sub(nearest), 0.18, 0).mul(near).toVar();
  const opening = rest.mark.mul(style.hasNoseMarks ? 1 : 0).toVar();
  const leather = style.hasNoseTint ? tint.rgb : vec3(0.05, 0.042, 0.04);
  surface.albedo.assign(
    mix(
      leather
        .mul(hash13(corner).mul(0.4).add(0.8))
        .mul(crease.mul(-0.6).add(1)),
      style.markColor,
      opening,
    ),
  );
  surface.roughness.assign(
    grain.y.lessThan(0).select(grain.y.negate(), style.noseRoughness),
  );
  surface.reflectance.assign(vec3(0.035).mul(opening.oneMinus()));
  surface.wrap.assign(0.2);
  surface.scatter.assign(vec3(0.3, 0.1, 0.08));
  surface.ambientOcclusion.assign(
    crease.mul(-0.5).add(1).mul(opening.mul(-0.6).add(1)),
  );
  bump.assign(
    vec3(towards.dot(rest.along), towards.dot(rest.side), 0)
      .mul(near)
      .mul(0.5)
      .mul(opening.oneMinus()),
  );
}
/** Lids and lips. In the simplest coat the eyes are painted here too. */
function paintDarkSkin(surface: Surface, painted: PaintedEyes) {
  const { isEye, color } = painted;
  surface.albedo.assign(isEye.select(color, vec3(0.012, 0.01, 0.01)));
  surface.roughness.assign(isEye.select(float(0.1), float(0.32)));
  surface.film.assign(isEye.select(float(1), float(0)));
  surface.wrap.assign(isEye.select(float(0), float(0.25)));
  surface.scatter.assign(vec3(0.5, 0.15, 0.1));
  surface.reflectance.assign(vec3(0.035));
}
function paintMouth(surface: Surface) {
  surface.albedo.assign(vec3(0.25, 0.08, 0.08));
  surface.roughness.assign(0.22);
  surface.wrap.assign(0.6);
  surface.scatter.assign(vec3(0.9, 0.25, 0.2));
  surface.film.assign(0.5);
}
function paintBareSkin(surface: Surface, rest: Rest, bump: Bump) {
  const at = rest.position.div(PORE_CELL).toVar();
  const near = rest.visible(1 / PORE_CELL).toVar();
  const fine = valueNoise(at).toVar();
  const pore = rising(fine, 0.72, 0.9).mul(near).toVar();
  surface.albedo.mulAssign(
    pore
      .mul(-0.25)
      .add(1)
      .mul(valueNoise(at.mul(0.23).add(5.1)).mul(0.16).add(0.92)),
  );
  bump.assign(
    vec3(fine.sub(0.5), valueNoise(at.add(9.3)).sub(0.5), 0)
      .mul(0.12)
      .mul(near),
  );
  surface.roughness.assign(mix(0.62, 0.3, grain.x));
  surface.wrap.assign(0.55);
  surface.scatter.assign(vec3(0.85, 0.35, 0.25));
  surface.translucency.assign(0.5);
  surface.ambientOcclusion.assign(pore.mul(-0.3).add(1));
}
function paintClaw(surface: Surface, rest: Rest, bump: Bump) {
  const { position, along, visible } = rest;
  const frequency = 1 / CLAW_GROOVE;
  const near = visible(frequency).toVar();
  const middle = visible(frequency * 0.2).toVar();
  const fine = streak(position, along, float(frequency), float(14)).toVar();
  const broad = streak(
    position.add(1.3),
    along,
    float(frequency * 0.2),
    float(10),
  ).toVar();
  const rings = position.dot(along).mul(700).add(broad.mul(4)).sin();
  surface.albedo.mulAssign(mix(1, fine.mul(0.4).add(0.8), near));
  surface.albedo.mulAssign(
    mix(1, broad.mul(0.6).add(0.7).mul(rings.mul(0.04).add(0.96)), middle),
  );
  bump.y.assign(
    fine.sub(0.5).mul(0.35).mul(near).add(broad.sub(0.5).mul(0.5).mul(middle)),
  );
  const gloss = grain.x.greaterThan(0).select(grain.x, float(0.6)).toVar();
  surface.roughness.assign(mix(0.55, 0.12, gloss));
  surface.film.assign(gloss.mul(0.25));
  surface.anisotropy.assign(0.6);
  surface.wrap.assign(0.15);
  surface.scatter.assign(surface.albedo.mul(0.8).add(0.02));
  surface.translucency.assign(0.35);
}
type PaintedEyes = { isEye: Node<"bool">; color: Vec3 };
function findPaintedEyes({ eyes }: CoatStyle): PaintedEyes {
  const isEye = float(0).toVar();
  const color = vec3(0).toVar();
  If(paintsEyes.greaterThan(0.5), () => {
    for (const { center, radius, color: iris } of eyes) {
      const from = vec3(center.x, center.y, center.z);
      const distance = restPosition.distance(from).div(radius).toVar();
      If(distance.lessThan(1.25), () => {
        isEye.assign(1);
        color.assign(
          mix(
            vec3(iris.r, iris.g, iris.b),
            vec3(0.004),
            falling(distance, 0.55, 0.3),
          ),
        );
      });
    }
  });
  return { isEye: isEye.greaterThan(0.5), color };
}
/** The body under the fur: deep fur, nose, lids, mouth, bare skin and claws. */
export function paintSkin(surface: Surface, style: CoatStyle) {
  const frame = restFrame();
  const markWidth = fwidth(shape.y).max(0.0007).toVar();
  const mark = shape.y
    .smoothstep(markWidth.negate(), markWidth)
    .oneMinus()
    .toVar();
  Discard(shape.w.lessThan(style.seam.y));
  const rest: Rest = { ...frame, mark };
  const eyes = findPaintedEyes(style);
  const kind = eyes.isEye.select(float(DARK_SKIN), tint.a.round()).toVar();
  const bump = createBump();
  surface.albedo.assign(mix(tint.rgb, style.markColor, mark));
  surface.isHair.assign(kind.lessThan(0.5).select(1, 0));
  const isKind = (id: number) => kind.lessThan(id + 0.5);
  If(isKind(0), () => {
    If(hasLayers.greaterThan(0.5), () => {
      surface.occlusion.assign(SHADE_UNDER_FUR);
    }).Else(() => paintStreaks(surface, rest, bump));
  })
    .ElseIf(isKind(NOSE), () => paintNose(surface, { rest, style }, bump))
    .ElseIf(isKind(DARK_SKIN), () => paintDarkSkin(surface, eyes))
    .ElseIf(isKind(MOUTH), () => paintMouth(surface))
    .ElseIf(isKind(BARE_SKIN), () => paintBareSkin(surface, rest, bump))
    .Else(() => paintClaw(surface, rest, bump));
  const bitangent = surface.filmNormal.cross(surface.tangent);
  surface.normal.assign(
    surface.normal
      .add(surface.tangent.mul(bump.x))
      .add(bitangent.mul(bump.y))
      .normalize(),
  );
}
