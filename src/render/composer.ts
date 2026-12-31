import * as THREE from "three";
import { RenderPipeline, type Node } from "three/webgpu";
import {
  cameraFar,
  cameraNear,
  pass,
  perspectiveDepthToViewZ,
  screenUV,
  vec4,
} from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import type { Detail, Fineness } from "./detail";
import type { GraphicsDevice } from "./renderer";
import { tiltShift } from "./tilt-shift";
/** The fire is soft, so fewer pixels than the forest are enough for it. */
const FIRE_RESOLUTION: Record<Fineness, number> = { fine: 0.5, coarse: 0.34 };
const EDGE_SAMPLES = 4;
const BLOOM = { strength: 0.16, radius: 0.55, threshold: 1.1 } as const;
/** Draws the forest, then the fire volume at a lower resolution, and joins both. */
export class Composer {
  /** Objects of this scene are drawn over the forest and may read its depth. */
  readonly fireScene = new THREE.Scene();
  private readonly forestPass;
  private readonly firePass;
  private readonly glow;
  private readonly pipeline: RenderPipeline;
  private readonly plainImage: Node<"vec3">;
  private readonly glowingImage: Node<"vec3">;
  private readonly passOptions = { samples: 0 };
  private hasGlow = false;
  private miniature: ReturnType<typeof tiltShift> | null = null;
  constructor(
    private readonly device: GraphicsDevice,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ) {
    this.forestPass = pass(scene, camera, this.passOptions);
    this.firePass = pass(this.fireScene, camera, { samples: 0 });
    this.firePass.setResolutionScale(FIRE_RESOLUTION.fine);
    const fire = this.firePass.getTextureNode();
    const forest = this.forestPass.getTextureNode();
    const image = forest.rgb.mul(fire.a.oneMinus()).add(fire.rgb);
    this.glow = bloom(
      vec4(image, 1) as never,
      BLOOM.strength,
      BLOOM.radius,
      BLOOM.threshold,
    );
    this.plainImage = image;
    this.glowingImage = image.add(this.glow.rgb);
    this.pipeline = new RenderPipeline(device.renderer);
    this.connect();
  }
  /** View depth of the forest behind each pixel. It is negative, like in three.js. */
  get forestViewZ() {
    const depth = this.forestPass.getTextureNode("depth").sample(screenUV).r;
    return perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
  }
  setDetail({ fire, hasGlow, hasSmoothEdges }: Detail) {
    this.firePass.setResolutionScale(FIRE_RESOLUTION[fire]);
    this.hasGlow = hasGlow;
    this.setEdgeSamples(hasSmoothEdges ? EDGE_SAMPLES : 0);
    this.connect();
  }
  /** Shows the forest as a small model. */
  setMiniature(isMiniature: boolean) {
    if (isMiniature === (this.miniature !== null)) return;
    this.miniature?.dispose();
    this.miniature = isMiniature ? tiltShift(this.image) : null;
    this.connect();
  }
  async compile() {
    const { renderer } = this.device;
    await this.forestPass.compileAsync(renderer);
    await this.firePass.compileAsync(renderer);
  }
  render() {
    const { info } = this.device.renderer;
    info.autoReset = false;
    info.reset();
    this.pipeline.render();
  }
  dispose() {
    this.forestPass.dispose();
    this.firePass.dispose();
    this.glow.dispose();
    this.miniature?.dispose();
    this.pipeline.dispose();
  }
  private get image() {
    return this.hasGlow ? this.glowingImage : this.plainImage;
  }
  private setEdgeSamples(samples: number) {
    if (this.passOptions.samples === samples) return;
    this.passOptions.samples = samples;
    this.forestPass.renderTarget.samples = samples;
    this.forestPass.renderTarget.dispose();
    // The fire reads the depth of the forest, which now has another type of texture.
    this.fireScene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      // three.js keeps the old shader unless a property of the material differs.
      Object.assign(object.material, { depthSamples: samples });
      object.material.needsUpdate = true;
    });
  }
  private connect() {
    this.pipeline.outputNode = vec4(this.miniature?.color ?? this.image, 1);
    this.pipeline.needsUpdate = true;
  }
}
