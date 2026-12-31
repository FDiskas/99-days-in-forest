import * as THREE from "three";
import type { Node } from "three/webgpu";
import {
  float,
  Fn,
  fog,
  int,
  Loop,
  max,
  positionView,
  positionWorld,
  uniform,
} from "three/tsl";
import { CONFIG } from "../config";
import {
  DAY_SECONDS,
  DAY_VISIBILITY,
  DAYLIGHT_SECONDS,
  NIGHT_VISIBILITY,
} from "../domain/constants";
import type { Vec2 } from "../domain/types";
import type { NightKind } from "../domain/weather";
import type { FlameLights } from "./flame-lights";
import { SHADOW_ONLY_LAYER, SUN_SHADOW_LAYER } from "./layers";
import { daylight } from "./materials";
import { beforeToneMapping } from "./tone";
const SUNRISE_SECONDS = 15;
const SUNSET_SECONDS = 25;
const NIGHTFALL_SECONDS = 15;
const FIRST_LIGHT_SECONDS = 12;
type Mood = {
  sky: THREE.Color;
  zenith: THREE.Color;
  light: THREE.Color;
  lightIntensity: number;
  fillIntensity: number;
  fogNear: number;
  fogFar: number;
};
const mood = (
  [sky, zenith, light]: [string, string, string],
  rest: Omit<Mood, "sky" | "zenith" | "light">,
): Mood => ({
  sky: new THREE.Color(sky),
  zenith: new THREE.Color(zenith),
  light: new THREE.Color(light),
  ...rest,
});
const DAY = mood(["#9fabae", "#66809a", "#f2e3c8"], {
  lightIntensity: 3,
  fillIntensity: 1.25,
  fogNear: 8,
  fogFar: DAY_VISIBILITY,
});
const TWILIGHT = mood(["#5a4338", "#2b2c3a", "#d9703a"], {
  lightIntensity: 0.55,
  fillIntensity: 0.5,
  fogNear: 5,
  fogFar: 95,
});
const NIGHT = mood(["#121d29", "#070c15", "#9db8dc"], {
  lightIntensity: 1.5,
  fillIntensity: 0.5,
  fogNear: 2,
  fogFar: NIGHT_VISIBILITY,
});
/** What is left of the light and of the view at the height of a storm. */
const STORM = {
  sky: new THREE.Color("#4d565c"),
  zenith: new THREE.Color("#343c44"),
  light: 0.22,
  fill: 0.62,
  sight: 0.55,
} as const;
/** What a special night changes. Shares multiply the values of a usual night. */
type NightLook = {
  sky: THREE.Color;
  zenith: THREE.Color;
  light: THREE.Color;
  lightShare: number;
  fillShare: number;
  sight: number;
  /** Colour and strength of the moon in the sky. */
  moon: THREE.Color;
};
const nightLook = (
  [sky, zenith, light]: [string, string, string],
  rest: Omit<NightLook, "sky" | "zenith" | "light">,
): NightLook => ({
  sky: new THREE.Color(sky),
  zenith: new THREE.Color(zenith),
  light: new THREE.Color(light),
  ...rest,
});
const SPECIAL_NIGHTS: Record<Exclude<NightKind, "calm">, NightLook> = {
  fog: nightLook(["#28313a", "#1c232b", "#9fb0c4"], {
    lightShare: 0.45,
    fillShare: 1.25,
    sight: CONFIG.specialNights.fogSight,
    moon: new THREE.Color(0.22, 0.24, 0.27),
  }),
  bloodMoon: nightLook(["#2c0e0d", "#150506", "#e0705a"], {
    lightShare: 1.15,
    fillShare: 1,
    sight: 1,
    moon: new THREE.Color(1.15, 0.24, 0.13),
  }),
  frost: nightLook(["#22384f", "#0c1828", "#cfe2ff"], {
    lightShare: 1.45,
    fillShare: 1.35,
    sight: 1,
    moon: new THREE.Color(1.05, 1.12, 1.2),
  }),
};
const USUAL_MOON = new THREE.Color(1, 1, 1);
const SUN_OFFSET = new THREE.Vector3(-38, 50, 25);
const MOON_OFFSET = new THREE.Vector3(40, 44, -34);
/** From the player to the moon, so that the moon in the sky matches its shadows. */
export const MOON_DIRECTION = MOON_OFFSET.clone().normalize();
const FOG_CURVE = 1.7;
const createFogUniforms = () => ({
  color: uniform(DAY.sky.clone()),
  near: uniform(DAY.fogNear),
  far: uniform(DAY.fogFar),
});
const cloudColor = new THREE.Color();
type FogUniforms = ReturnType<typeof createFogUniforms>;
/** Inside this share of its reach a flame drives the fog away completely. */
const CLEAR_SHARE = 0.35;
/** From this share of the largest distance on, the light of flames gets weaker. */
const SIGHT_FADE = 0.55;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
/** Owns the sky colour, fog and the one shadow-casting light: sun by day, moon by night. */
export class Atmosphere {
  readonly fog = createFogUniforms();
  readonly zenith = new THREE.Color();
  darkness = 0;
  /** 0 in calm weather, 1 at the height of a storm. */
  storm = 0;
  /** 0 in clear air, 1 when nothing far away can be seen. */
  haze = 0;
  readonly moon = USUAL_MOON.clone();
  private readonly fill = new THREE.HemisphereLight("#c3d0dc", "#443f2f");
  private readonly key = new THREE.DirectionalLight();
  constructor(
    scene: THREE.Scene,
    shadowMapSize: number,
    private readonly flames: FlameLights,
  ) {
    const { shadow } = this.key;
    this.key.castShadow = true;
    shadow.mapSize.setScalar(shadowMapSize);
    Object.assign(shadow.camera, {
      left: -31,
      right: 31,
      top: 31,
      bottom: -31,
      near: 0.1,
      far: 150,
    });
    shadow.camera.layers.enable(SHADOW_ONLY_LAYER);
    shadow.camera.layers.enable(SUN_SHADOW_LAYER);
    shadow.bias = -0.0002;
    shadow.normalBias = 0.09;
    shadow.radius = 3;
    shadow.autoUpdate = false;
    shadow.needsUpdate = true;
    (scene as THREE.Scene & { fogNode: Node }).fogNode = fogNode(
      this.fog,
      flames.fog,
    );
    scene.add(this.key, this.key.target, this.fill);
  }
  get sky() {
    return this.fog.color.value;
  }
  /** Metres to the end of the fog, or to the light of a flame behind it. */
  viewDistanceFrom(viewer: THREE.Vector3) {
    return Math.max(this.fog.far.value, this.flames.viewDistanceFrom(viewer));
  }
  /** Share of the light that fog takes on its way over this distance. */
  fogAfter(distance: number) {
    const { near, far } = this.fog;
    return smoothstep(distance, near.value, far.value) ** FOG_CURVE;
  }
  /** Share of the light of a flame that is lost on its way over this distance. */
  fogOnFlame(distance: number) {
    const sight = this.flames.fog.sight.value;
    if (!sight) return this.fogAfter(distance);
    return Math.min(
      this.fogAfter(distance),
      smoothstep(distance, sight * SIGHT_FADE, sight),
    );
  }
  /** Shadows are drawn only when this is called, not for every frame. */
  refreshShadow() {
    this.key.shadow.needsUpdate = this.key.castShadow;
  }
  /** The space whose objects throw shadows into the picture. */
  shadowFrustum() {
    const { shadow } = this.key;
    this.key.updateMatrixWorld();
    shadow.updateMatrices(this.key);
    return shadow.getFrustum();
  }
  /** A change rebuilds every shader, so only a new level of detail may call this. */
  setShadows(isEnabled: boolean) {
    this.key.castShadow = isEnabled;
  }
  update(
    elapsed: number,
    player: Vec2,
    { storm, night }: { storm: number; night: NightKind },
  ) {
    this.storm = storm;
    const hour = elapsed % DAY_SECONDS;
    const isNight = hour >= DAYLIGHT_SECONDS;
    const depth = isNight
      ? Math.min(
          (hour - DAYLIGHT_SECONDS) / NIGHTFALL_SECONDS,
          (DAY_SECONDS - hour) / FIRST_LIGHT_SECONDS,
        )
      : Math.min(
          hour / SUNRISE_SECONDS,
          (DAYLIGHT_SECONDS - hour) / SUNSET_SECONDS,
        );
    const amount = clamp(depth, 0, 1);
    this.darkness = isNight ? amount : 0;
    daylight.value = isNight ? 0.25 * (1 - amount) : lerp(0.25, 1, amount);
    this.blend(isNight ? NIGHT : DAY, amount);
    this.changeNight(night);
    this.haze = Math.max(storm, night === "fog" ? this.darkness : 0);
    this.overcast(storm);
    const offset = isNight ? MOON_OFFSET : SUN_OFFSET;
    this.key.position.set(player.x + offset.x, offset.y, player.z + offset.z);
    this.key.target.position.set(player.x, 0, player.z);
    this.key.target.updateMatrixWorld();
  }
  /** Clouds take the light and rain the view. The night sky only gets darker. */
  private overcast(storm: number) {
    const cloud = storm * lerp(0.35, 1, daylight.value);
    this.fog.color.value.lerp(
      cloudColor.copy(STORM.sky).multiplyScalar(daylight.value),
      cloud,
    );
    this.zenith.lerp(
      cloudColor.copy(STORM.zenith).multiplyScalar(daylight.value),
      cloud,
    );
    this.key.intensity *= lerp(1, STORM.light, storm);
    this.fill.intensity *= lerp(1, STORM.fill, storm);
    this.fog.far.value *= lerp(1, STORM.sight, storm * daylight.value);
    daylight.value *= lerp(1, 0.55, storm);
  }
  /** Special nights come and go with the darkness. */
  private changeNight(night: NightKind) {
    this.moon.copy(USUAL_MOON);
    if (night === "calm") return;
    const look = SPECIAL_NIGHTS[night];
    const share = this.darkness;
    this.moon.lerp(look.moon, share);
    this.fog.color.value.lerp(look.sky, share);
    this.zenith.lerp(look.zenith, share);
    this.key.color.lerp(look.light, share);
    this.key.intensity *= lerp(1, look.lightShare, share);
    this.fill.intensity *= lerp(1, look.fillShare, share);
    this.fog.far.value *= lerp(1, look.sight, share);
  }
  private blend(goal: Mood, amount: number) {
    const mix = (pick: (mood: Mood) => number) =>
      lerp(pick(TWILIGHT), pick(goal), amount);
    this.fog.color.value.copy(TWILIGHT.sky).lerp(goal.sky, amount);
    this.zenith.copy(TWILIGHT.zenith).lerp(goal.zenith, amount);
    this.key.color.copy(TWILIGHT.light).lerp(goal.light, amount);
    // The light turns from sun to moon at the horizon, so it fades out there.
    this.key.intensity = goal.lightIntensity * amount;
    this.fill.intensity = mix((m) => m.fillIntensity);
    this.fog.near.value = mix((m) => m.fogNear);
    this.fog.far.value = mix((m) => m.fogFar);
  }
}
/** 1 where a flame lights the place, 0 in the dark and where the flame is too far away. */
const litByFlame = ({ pools, count, sight }: FlameLights["fog"]) =>
  Fn(() => {
    const light = float(0).toVar();
    Loop(
      { start: int(0), end: count, type: "int", condition: "<" },
      ({ i }) => {
        const pool = pools.element(i);
        const share = positionWorld.distance(pool.xyz).div(pool.w);
        light.assign(max(light, share.smoothstep(CLEAR_SHARE, 1).oneMinus()));
      },
    );
    const loss = positionView.z
      .negate()
      .smoothstep(sight.mul(SIGHT_FADE), sight.add(0.01));
    return light.mul(loss.oneMinus());
  })();
/**
 * Distance fog and ground mist. The mix happens in linear light, where a pale fog
 * covers dark trees too early, so the curve starts slowly.
 */
function fogNode(
  { color, near, far }: FogUniforms,
  flames: FlameLights["fog"],
) {
  const depth = positionView.z.negate();
  const distanceFog = depth.smoothstep(near, far);
  const groundMist = positionWorld.y
    .smoothstep(float(-2), float(7))
    .oneMinus()
    .mul(depth.smoothstep(float(6), float(70)))
    .mul(0.42);
  const clearness = max(
    distanceFog.oneMinus().mul(groundMist.oneMinus()),
    litByFlame(flames),
  );
  return fog(beforeToneMapping(color.rgb), clearness.oneMinus().pow(FOG_CURVE));
}
