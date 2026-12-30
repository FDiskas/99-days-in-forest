import { defineConfig } from "@playwright/test";
const GPU_ARGUMENTS = ["--ignore-gpu-blocklist", "--enable-unsafe-webgpu"];
/** Computers without a graphics card test the WebGL 2 fallback in software. */
const SOFTWARE_ARGUMENTS = [
  "--enable-webgl",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--disable-features=WebGPU",
];
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60000,
  use: {
    viewport:
      process.env.PLAYWRIGHT_VIEWPORT === "1440"
        ? { width: 2560, height: 1440 }
        : { width: 1280, height: 720 },
    baseURL: "http://127.0.0.1:5197",
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    launchOptions: {
      args:
        process.env.PLAYWRIGHT_GPU === "1" ? GPU_ARGUMENTS : SOFTWARE_ARGUMENTS,
    },
    screenshot: "only-on-failure",
  },
  webServer: {
    command:
      "bunx vite preview --host 127.0.0.1 --port 5197 --outDir dist-test",
    url: "http://127.0.0.1:5197",
    timeout: 30000,
    reuseExistingServer: false,
    env: { VITE_TEST: "1" },
  },
  reporter: "list",
});
