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
import type { GraphicsDevice } from "./renderer";
/** The fire is soft, so fewer pixels than the forest are enough for it. */
const FIRE_RESOLUTION = { fine: 0.5, coarse: 0.34 } as const;
/** Smooth edges cost too much without a graphics card. */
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
  private readonly plainImage: Node;
  private readonly glowingImage: Node;
  constructor(
    private readonly device: GraphicsDevice,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ) {
    this.forestPass = pass(scene, camera, {
      samples: device.isSoftware ? 0 : EDGE_SAMPLES,
    });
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
    this.plainImage = vec4(image, 1);
    this.glowingImage = vec4(image.add(this.glow.rgb), 1);
    this.pipeline = new RenderPipeline(device.renderer, this.glowingImage);
    if (device.isSoftware) this.setDetail("coarse");
  }
  /** View depth of the forest behind each pixel. It is negative, like in three.js. */
  get forestViewZ() {
    const depth = this.forestPass.getTextureNode("depth").sample(screenUV).r;
    return perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
  }
  setDetail(detail: keyof typeof FIRE_RESOLUTION) {
    this.firePass.setResolutionScale(FIRE_RESOLUTION[detail]);
    this.setGlow(detail === "fine" && !this.device.isSoftware);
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
    this.pipeline.dispose();
  }
  private setGlow(isEnabled: boolean) {
    this.pipeline.outputNode = isEnabled ? this.glowingImage : this.plainImage;
    this.pipeline.needsUpdate = true;
  }
}
