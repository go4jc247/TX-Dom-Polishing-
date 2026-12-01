// What the service worker does, written against small interfaces so it runs in Node tests (sw.ts wires it to the
// browser). The page opens at once from the copy saved last time, and a fresh copy is fetched behind it; when the
// fresh copy's version stamp differs, it replaces the saved one, open pages are told, and saved bundles the new page
// no longer uses are dropped. Bundles are named by their content, so a saved one is always right. Everything else
// (the manifest, icons, /ws, /_join) goes to the network untouched.
//
// Standard MW-023: answer with a clone of the saved copy and refresh with a separate fetch, and compare the version
// stamp, never the page text (Cloudflare adds its own script to every page).

/** The saved copy of the page is kept under this key, whatever address opened it. */
export const PAGE_KEY = "/";

/** The message open pages get when a new version of the page was saved. */
export const UPDATED = { t: "updated" } as const;

export interface CacheLike {
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
  keys(): Promise<readonly Request[]>;
  delete(key: Request): Promise<boolean>;
}

export interface WorkerDeps {
  readonly cache: () => Promise<CacheLike>;
  readonly fetch: (input: Request | string) => Promise<Response>;
  /** Tells every open page. */
  readonly tell: (message: typeof UPDATED) => Promise<void>;
}

/** What the worker does with a request: answers it as the page, as a bundle, or lets it pass to the network. */
export type Route = "page" | "asset" | "pass";

/** The parts of a request the route depends on. */
export interface RequestInfo {
  readonly url: string;
  readonly method: string;
  readonly mode: string;
  /** Whether it asks for part of the file (media elements do); those always go to the network. */
  readonly range: boolean;
}

/**
 * The page is any navigation to the site's root, with a join code or without: on most hosts the address has none, and
 * the page must still open offline. Josh's gate is unaffected: a browser only has this worker after the gate let it
 * in, and a home-screen app starts from the address with the code.
 */
export function routeOf(request: RequestInfo, origin: string): Route {
  const url = new URL(request.url);
  if (request.method !== "GET" || request.range || url.origin !== origin) return "pass";
  if (request.mode === "navigate") return url.pathname === "/" ? "page" : "pass";
  return url.pathname.startsWith("/assets/") ? "asset" : "pass";
}

const VERSION = /<meta name="tx42-version" content="([0-9a-f]+)"/;
const ASSET = /\/assets\/[^"'()\s\\]+/g;

/** The version stamp the build put in the page, or null if it has none. */
export function versionOf(html: string): string | null {
  return VERSION.exec(html)?.[1] ?? null;
}

/** The bundle paths the page refers to. */
export function assetsOf(html: string): ReadonlySet<string> {
  return new Set(html.match(ASSET) ?? []);
}

/** A copy fit to save and to answer a navigation with: not marked as redirected, whatever the fetch followed. */
async function savable(response: Response): Promise<Response> {
  const headers = new Headers(response.headers);
  for (const name of ["set-cookie", "content-encoding", "content-length"]) headers.delete(name);
  return new Response(await response.text(), { status: response.status, headers });
}

/** Drops saved bundles the page no longer refers to; the page itself stays. */
async function prune(cache: CacheLike, html: string): Promise<void> {
  const keep = assetsOf(html);
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/assets/") && !keep.has(path)) await cache.delete(request);
  }
}

/** The version of the page saved now, or null with none saved. */
async function savedVersion(cache: CacheLike): Promise<string | null> {
  const hit = await cache.match(PAGE_KEY);
  return hit === undefined ? null : versionOf(await hit.text());
}

/**
 * Fetches the page fresh and saves it if its version differs from the one saved; returns it either way. The saved
 * version is read again just before saving, so a refresh another tab finished meanwhile is not saved twice.
 */
async function refresh(deps: WorkerDeps, url: string, saved: string | null): Promise<Response> {
  const fresh = await deps.fetch(url);
  if (fresh.status !== 200) return fresh;
  const copy = await savable(fresh);
  const html = await copy.clone().text();
  const version = versionOf(html);
  if (version === null || version === saved) return copy;
  const cache = await deps.cache();
  if ((await savedVersion(cache)) === version) return copy;
  await cache.put(PAGE_KEY, copy.clone());
  await prune(cache, html);
  if (saved !== null) await deps.tell(UPDATED);
  return copy;
}

/**
 * Answers a navigation to the page: the saved copy at once, with the refresh left to `wait`; with nothing saved, the
 * network's answer, which is saved for next time.
 */
export async function servePage(
  deps: WorkerDeps,
  request: Request,
  wait: (work: Promise<unknown>) => void,
): Promise<Response> {
  const hit = await (await deps.cache()).match(PAGE_KEY);
  if (hit === undefined) return refresh(deps, request.url, null);
  const saved = versionOf(await hit.clone().text());
  wait(refresh(deps, request.url, saved).catch(() => undefined));
  return hit.clone();
}

/** A page asks the worker to check for a newer version now (Check for Updates). */
export const CHECK = { t: "check" } as const;

/**
 * Checks for a newer page now: fetches it fresh from `url` and saves it if its version is new, as a navigation would.
 * Returns the newest version, which is then the one saved, or null when the page couldn't be fetched.
 */
export async function checkPage(deps: WorkerDeps, url: string): Promise<string | null> {
  const fresh = await refresh(deps, url, await savedVersion(await deps.cache()));
  return fresh.status === 200 ? versionOf(await fresh.text()) : null;
}

/** Answers a bundle from the saved copy, or fetches and saves it. */
export async function serveAsset(deps: WorkerDeps, request: Request): Promise<Response> {
  const cache = await deps.cache();
  const path = new URL(request.url).pathname;
  const hit = await cache.match(path);
  if (hit !== undefined) return hit;
  const response = await deps.fetch(request);
  if (response.status === 200) await cache.put(path, response.clone());
  return response;
}
