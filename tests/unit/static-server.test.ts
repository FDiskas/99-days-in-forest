import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStaticHandler } from "../../scripts/static-server";

const PAGE = "<!doctype html><title>Miškas</title>";
const BUNDLE = "console.log('forest');";
let folder: string;
let handle: (request: Request) => Response;

function get(path: string, headers: Record<string, string> = {}) {
  return handle(new Request("http://localhost" + path, { headers }));
}

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "static-server-"));
  await Bun.write(join(folder, "secret.txt"), "secret");
  const root = join(folder, "dist");
  await Bun.write(join(root, "index.html"), PAGE);
  await Bun.write(join(root, "assets/index-abc123.js"), BUNDLE);
  await Bun.write(join(root, "assets/bark.jpg"), "image");
  handle = await createStaticHandler(root);
});
afterAll(() => rm(folder, { recursive: true, force: true }));

test("the root URL serves the game page", async () => {
  const response = get("/");
  expect(response.headers.get("Content-Type")).toStartWith("text/html");
  expect(await response.text()).toBe(PAGE);
});

test("a room link with a query serves the game page", async () => {
  expect(await get("/?room=ABC123").text()).toBe(PAGE);
});

test("a bundle is compressed for a browser that accepts gzip", async () => {
  const response = get("/assets/index-abc123.js", {
    "Accept-Encoding": "gzip, br",
  });
  expect(response.headers.get("Content-Encoding")).toBe("gzip");
  const text = new TextDecoder().decode(
    Bun.gunzipSync((await response.bytes()) as Uint8Array<ArrayBuffer>),
  );
  expect(text).toBe(BUNDLE);
});

test("a bundle is plain for a client without gzip", async () => {
  const response = get("/assets/index-abc123.js");
  expect(response.headers.has("Content-Encoding")).toBe(false);
  expect(await response.text()).toBe(BUNDLE);
});

test("only hashed bundles are cached forever", () => {
  const cacheOf = (path: string) => get(path).headers.get("Cache-Control");
  expect(cacheOf("/assets/index-abc123.js")).toContain("immutable");
  expect(cacheOf("/assets/bark.jpg")).toBe("no-cache");
  expect(cacheOf("/")).toBe("no-cache");
});

test("an unchanged file is not sent again", () => {
  const etag = get("/assets/bark.jpg").headers.get("ETag")!;
  expect(get("/assets/bark.jpg", { "If-None-Match": etag }).status).toBe(304);
});

test("missing files and files outside the root are not found", () => {
  expect(get("/missing.js").status).toBe(404);
  expect(get("/../secret.txt").status).toBe(404);
  expect(get("/..%2fsecret.txt").status).toBe(404);
});

test("write requests are refused", () => {
  const request = new Request("http://localhost/", { method: "POST" });
  expect(handle(request).status).toBe(405);
});

test("a folder without a build is an error", () => {
  expect(createStaticHandler(join(folder, "dist/assets"))).rejects.toThrow(
    "No index.html",
  );
});
