// Serves the built client from its folder. A request path maps to a file only inside that folder; anything that
// would reach outside it, or names a hidden file, is not found. Bundles with a content hash in their name are cached
// for good; the page, service worker and manifest are checked on every load so a new build is picked up.

import { createReadStream, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";

const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
};

/**
 * A bundle the build named by its content: in assets/, ending in esbuild's hash (8 base-32 letters and digits) before
 * .js or .css, as the build's `assets/[name]-[hash]` names give. Only these may be cached for good.
 */
const HASHED = /^assets\/[^/]+-[A-Z2-7]{8}\.(?:js|css)$/;

export interface Asset {
  readonly file: string;
  readonly type: string;
  readonly cache: string;
}

function decode(path: string): string | null {
  try {
    return decodeURIComponent(path);
  } catch {
    return null;
  }
}

/** The file a request path names inside `root`, or null if it names nothing that may be served. */
export function assetFor(root: string, urlPath: string): Asset | null {
  const path = decode(urlPath.split("?")[0] ?? "");
  if (path === null || !path.startsWith("/") || path.includes("\0")) return null;
  const relative = path === "/" ? "index.html" : path.slice(1);
  if (relative.split(/[\\/]/).some((part) => part.startsWith("."))) return null;
  const file = resolve(root, relative);
  if (!file.startsWith(resolve(root) + sep)) return null;
  const type = TYPES[extname(file).toLowerCase()];
  if (type === undefined) return null;
  const cache = HASHED.test(relative) ? "public, max-age=31536000, immutable" : "no-cache";
  return { file, type, cache };
}

function isFile(file: string): boolean {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Answers a GET or HEAD for the built client; other methods are refused. */
export function serveStatic(root: string, req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { allow: "GET, HEAD" }).end();
    return;
  }
  const asset = assetFor(root, req.url ?? "/");
  if (asset === null || !isFile(asset.file)) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("not found");
    return;
  }
  res.writeHead(200, { "content-type": asset.type, "cache-control": asset.cache, "x-content-type-options": "nosniff" });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(asset.file)
    .on("error", () => res.destroy())
    .pipe(res);
}
