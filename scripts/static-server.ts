import { resolve } from "node:path";

const DEFAULT_PORT = 3000;
const COMPRESSIBLE = /\.(html|js|css|gltf)$/;
/** Vite puts a content hash in these names, so a changed file gets a new URL. */
const HASHED_BUNDLE = /^\/assets\/.+\.(js|css)$/;
const CACHE_FOREVER = "public, max-age=31536000, immutable";
const REVALIDATE = "no-cache";

interface StaticFile {
  path: string;
  etag: string;
  headers: Record<string, string>;
  gzipped?: Uint8Array<ArrayBuffer>;
}

async function loadFile(path: string, url: string): Promise<StaticFile> {
  const file = Bun.file(path);
  const content = await file.bytes();
  const etag = `W/"${Bun.hash(content).toString(16)}"`;
  const headers = {
    "Content-Type": file.type,
    "Cache-Control": HASHED_BUNDLE.test(url) ? CACHE_FOREVER : REVALIDATE,
    ETag: etag,
  };
  if (!COMPRESSIBLE.test(url)) return { path, etag, headers };
  return {
    path,
    etag,
    headers: { ...headers, Vary: "Accept-Encoding" },
    gzipped: Bun.gzipSync(content),
  };
}

/** Only files found here can be served, so a request cannot leave the root. */
async function indexFiles(root: string): Promise<Map<string, StaticFile>> {
  const files = new Map<string, StaticFile>();
  for await (const name of new Bun.Glob("**/*").scan(root)) {
    const url = "/" + name.replaceAll("\\", "/");
    files.set(url, await loadFile(resolve(root, name), url));
  }
  const home = files.get("/index.html");
  if (!home) throw new Error(`No index.html in ${root}. Run the build first.`);
  return files.set("/", home);
}

function respond(file: StaticFile, request: Request): Response {
  const { headers, gzipped } = file;
  if (request.headers.get("If-None-Match") === file.etag)
    return new Response(null, { status: 304, headers });
  const acceptsGzip = request.headers.get("Accept-Encoding")?.includes("gzip");
  if (gzipped && acceptsGzip)
    return new Response(gzipped, {
      headers: { ...headers, "Content-Encoding": "gzip" },
    });
  return new Response(Bun.file(file.path), { headers });
}

export async function createStaticHandler(
  root: string,
): Promise<(request: Request) => Response> {
  const files = await indexFiles(root);
  return (request) => {
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response("Method not allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    const file = files.get(new URL(request.url).pathname);
    return file
      ? respond(file, request)
      : new Response("Not found", { status: 404 });
  };
}

if (import.meta.main) {
  const server = Bun.serve({
    port: Number(process.env.PORT ?? DEFAULT_PORT),
    fetch: await createStaticHandler(resolve(import.meta.dir, "../dist")),
  });
  console.log(`Serving the game on port ${server.port}`);
  // As process 1 in a container, Bun must handle the stop signal itself.
  process.on("SIGTERM", () => process.exit(0));
}
