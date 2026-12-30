import { spawn } from "bun";
const build = spawn(["bun", "x", "vite", "build", "--outDir", "dist-test"], {
  env: { ...process.env, VITE_TEST: "1" },
  stdout: "inherit",
  stderr: "inherit",
});
if ((await build.exited) !== 0) process.exit(1);
const test = spawn(["bun", "x", "playwright", "test"], {
  env: process.env,
  stdout: "inherit",
  stderr: "inherit",
});
process.exit(await test.exited);
