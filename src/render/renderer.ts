import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu";
import { EXPOSURE } from "./tone";
export type GraphicsDevice = {
  renderer: WebGPURenderer;
  adapter: string;
  /** The processor draws instead of a graphics card. */
  isSoftware: boolean;
  /** Only WebGPU on a real card simulates the fire. WebGL 2 is for old browsers. */
  canSimulate: boolean;
  /** A phone or a tablet. */
  isHandheld: boolean;
};
const MAX_PIXEL_RATIO = 1.5;
const SOFTWARE_PIXEL_RATIO = 0.75;
type WebGpuBackend = { device: GPUDevice };
type WebGlBackend = { gl: WebGL2RenderingContext };
function describeAdapter(renderer: WebGPURenderer, isWebGpu: boolean) {
  if (isWebGpu) {
    const { device } = renderer.backend as unknown as WebGpuBackend;
    const { vendor, architecture, description } = device.adapterInfo;
    return `WebGPU ${[vendor, architecture, description].filter(Boolean).join(" ")}`;
  }
  const { gl } = renderer.backend as unknown as WebGlBackend;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return `WebGL2 ${info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ""}`;
}
/** Starts the graphics card. This is asynchronous, unlike WebGLRenderer. */
export async function createDevice(
  container: HTMLElement,
): Promise<GraphicsDevice> {
  const renderer = new WebGPURenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  await renderer.init();
  const isWebGpu = "isWebGPUBackend" in renderer.backend;
  const adapter = describeAdapter(renderer, isWebGpu);
  const isSoftware = /swiftshader|llvmpipe|software|basic render/i.test(
    adapter,
  );
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.id = "forest-canvas";
  renderer.domElement.tabIndex = 0;
  container.prepend(renderer.domElement);
  return {
    renderer,
    adapter,
    isSoftware,
    canSimulate: isWebGpu && !isSoftware,
    isHandheld: matchMedia("(pointer: coarse)").matches,
  };
}
export const bestPixelRatio = ({ isSoftware }: GraphicsDevice) =>
  isSoftware
    ? SOFTWARE_PIXEL_RATIO
    : Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
