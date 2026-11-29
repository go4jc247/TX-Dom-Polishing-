// Serves the built client from its folder. A request path maps to a file only inside that folder; anything that
// would reach outside it, or names a hidden file, is not found. Bundles with a content hash in their name are cached
// for good; the page, service worker and manifest are checked on every load so a new build is picked up, and a load
// that finds the file unchanged gets a bare 304.

import type { Stats } from "node:fs";
import { closeSync, createReadStream, fstatSync, openSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";
import { pipeline } from "node:stream";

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
 * A file the build named by its content: in assets/, ending in esbuild's hash (8 base-32 letters and digits) before
 * its extension, as the build's `assets/[name]-[hash]` names give. Only these may be cached for good.
 */
const HASHED = /^assets\/[^/]+-[A-Z2-7]{8}\.(?:js|css|svg|png|jpg|webp|mp3|woff2)$/;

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

/** An open file and its stats, read from the same handle, so a build replacing the file can't split them. */
interface OpenFile {
  readonly fd: number;
  readonly stats: Stats;
}

function openFile(file: string): OpenFile | null {
  let fd: number;
  try {
    fd = openSync(file, "r");
  } catch {
    return null;
  }
  const stats = fstatSync(fd);
  if (stats.isFile()) return { fd, stats };
  closeSync(fd);
  return null;
}

/** A tag that changes whenever the file's size or modified time does. */
export function etagOf(stats: Pick<Stats, "size" | "mtimeMs">): string {
  return `W/"${stats.size.toString(36)}-${Math.trunc(stats.mtimeMs).toString(36)}"`;
}

/** Answers a GET or HEAD for the built client; other methods are refused. */
export function serveStatic(root: string, req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { allow: "GET, HEAD" }).end();
    return;
  }
  const asset = assetFor(root, req.url ?? "/");
  const open = asset === null ? null : openFile(asset.file);
  if (asset === null || open === null) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("not found");
    return;
  }
  const { fd, stats } = open;
  const etag = etagOf(stats);
  const fresh = req.headers["if-none-match"] === etag;
  const headers = { "cache-control": asset.cache, etag, "x-content-type-options": "nosniff" };
  if (fresh) {
    closeSync(fd);
    res.writeHead(304, headers).end();
    return;
  }
  res.writeHead(200, { ...headers, "content-type": asset.type, "content-length": stats.size });
  if (req.method === "HEAD" || stats.size === 0) {
    closeSync(fd);
    res.end();
    return;
  }
  // Exactly the length announced, even if the file grows while it is sent.
  // pipeline closes the file if the client goes away part way.
  pipeline(createReadStream("", { fd, start: 0, end: stats.size - 1 }), res, () => undefined);
}
