import assert from "node:assert/strict";
import { test } from "node:test";
import type { CacheLike, RequestInfo, Route, WorkerDeps } from "../../../src/client/web/offline.ts";
import {
  PAGE_KEY,
  UPDATED,
  assetsOf,
  checkPage,
  routeOf,
  serveAsset,
  servePage,
  versionOf,
} from "../../../src/client/web/offline.ts";

const ORIGIN = "https://tx42.test";
const PAGE_URL = `${ORIGIN}/?join=ABCD`;

/** A cache in a Map, keyed by full address, as the browser's resolves a path against the worker's origin. */
class FakeCache implements CacheLike {
  readonly entries = new Map<string, Response>();

  async match(key: string): Promise<Response | undefined> {
    return this.entries.get(new URL(key, ORIGIN).href)?.clone();
  }

  async put(key: string, response: Response): Promise<void> {
    this.entries.set(new URL(key, ORIGIN).href, response);
  }

  async keys(): Promise<readonly Request[]> {
    return [...this.entries.keys()].map((url) => new Request(url));
  }

  async delete(key: Request): Promise<boolean> {
    return this.entries.delete(key.url);
  }

  has(path: string): boolean {
    return this.entries.has(new URL(path, ORIGIN).href);
  }
}

interface Rig {
  readonly deps: WorkerDeps;
  readonly cache: FakeCache;
  readonly told: unknown[];
  readonly fetched: string[];
  /** The work servePage left to finish after answering. */
  readonly pending: Promise<unknown>[];
}

function rig(network: (url: string) => Response | Promise<Response>): Rig {
  const cache = new FakeCache();
  const told: unknown[] = [];
  const fetched: string[] = [];
  const deps: WorkerDeps = {
    cache: async () => cache,
    fetch: async (input) => {
      const url = typeof input === "string" ? input : input.url;
      fetched.push(url);
      return network(url);
    },
    tell: async (message) => {
      told.push(message);
    },
  };
  return { deps, cache, told, fetched, pending: [] };
}

function page(version: string, assets: readonly string[] = []): string {
  const scripts = assets.map((a) => `<img src="${a}">`).join("");
  return `<!doctype html><meta name="tx42-version" content="${version}"><body>${scripts}</body>`;
}

function html(text: string, status = 200): Response {
  return new Response(text, { status, headers: { "content-type": "text/html" } });
}

async function open(r: Rig): Promise<string> {
  const response = await servePage(r.deps, new Request(PAGE_URL), (work) => r.pending.push(work));
  return response.text();
}

async function settle(r: Rig): Promise<void> {
  await Promise.all(r.pending.splice(0));
}

/**
 * Opens the page over a saved "aa01" copy and lets the refresh finish; checks the copy saved then is `after` (by
 * default the same one) and nobody was told.
 */
async function assertUntold(
  network: (cache: FakeCache) => Response | Promise<Response>,
  after = page("aa01"),
): Promise<void> {
  const r = rig(() => network(r.cache));
  await r.cache.put(PAGE_KEY, html(page("aa01")));
  await open(r);
  await settle(r);
  assert.equal(await (await r.cache.match(PAGE_KEY))?.text(), after);
  assert.deepEqual(r.told, []);
}
/** Where the worker sends a request to `url`; a plain GET unless `more` says otherwise. */
function route(url: string, mode: string, more: Partial<RequestInfo> = {}): Route {
  return routeOf({ url, mode, method: "GET", range: false, ...more }, ORIGIN);
}

test("a navigation to the root with a join code is the page", () => {
  assert.equal(route(PAGE_URL, "navigate"), "page");
});

test("a navigation to the root without a join code is the page too, so it opens offline on any host", () => {
  assert.equal(route(`${ORIGIN}/`, "navigate"), "page");
  assert.equal(route(`${ORIGIN}/?room=BCDFG`, "navigate"), "page");
});

test("with nothing saved, a page opened without a join code is fetched from its own address and saved", async () => {
  const r = rig(() => html(page("aa01")));
  const response = await servePage(r.deps, new Request(`${ORIGIN}/`), () => undefined);
  assert.equal(await response.text(), page("aa01"));
  assert.deepEqual(r.fetched, [`${ORIGIN}/`]);
  assert.equal(r.cache.has(PAGE_KEY), true);
});

test("navigations elsewhere, other methods and other origins pass", () => {
  assert.equal(route(`${ORIGIN}/manifest.json?join=A`, "navigate"), "pass");
  assert.equal(route(PAGE_URL, "navigate", { method: "POST" }), "pass");
  assert.equal(route("https://other.test/?join=A", "navigate"), "pass");
});

test("bundles are assets; the manifest, icons, the socket and the join code pass", () => {
  assert.equal(route(`${ORIGIN}/assets/tile-AB12.png`, "no-cors"), "asset");
  for (const path of ["/manifest.json", "/icons/icon-192.png", "/ws", "/_join", "/sw.js"]) {
    assert.equal(route(`${ORIGIN}${path}`, "cors"), "pass", path);
  }
});

test("a request for part of a file (audio does this) goes to the network", () => {
  assert.equal(route(`${ORIGIN}/assets/song-AB12.mp3`, "no-cors", { range: true }), "pass");
});

test("the version stamp is read from the page, or null without one", () => {
  assert.equal(versionOf(page("0d5ab8cbdee0cc27")), "0d5ab8cbdee0cc27");
  assert.equal(versionOf("<!doctype html><title>x</title>"), null);
});

test("the bundles a page refers to are found in attributes and styles", () => {
  const text = `<img src="/assets/a-1.png"><style>b{background:url(/assets/b-2.jpg)}</style><i data-x='/assets/c-3.mp3'>`;
  assert.deepEqual([...assetsOf(text)].sort(), ["/assets/a-1.png", "/assets/b-2.jpg", "/assets/c-3.mp3"]);
});

test("with nothing saved, the network's page is shown and saved, and nobody is told", async () => {
  const r = rig(() => html(page("aa01")));
  assert.equal(await open(r), page("aa01"));
  assert.equal(await (await r.cache.match(PAGE_KEY))?.text(), page("aa01"));
  assert.deepEqual(r.told, []);
});

test("a saved page opens at once, without waiting for the fresh copy", async () => {
  const r = rig(() => new Promise<Response>(() => undefined));
  await r.cache.put(PAGE_KEY, html(page("aa01")));
  assert.equal(await open(r), page("aa01"));
  assert.deepEqual(r.fetched, [PAGE_URL]);
  assert.equal(r.pending.length, 1);
});

test("an unchanged fresh copy changes nothing", async () => {
  await assertUntold(() => html(page("aa01")));
});

test("a new version another tab saved meanwhile is not saved or told again", async () => {
  const network = async (cache: FakeCache): Promise<Response> => {
    await cache.put(PAGE_KEY, html(page("bb02")));
    return html(page("bb02"));
  };
  await assertUntold(network, page("bb02"));
});

test("a fresh copy with a new version replaces the saved one and open pages are told", async () => {
  const r = rig(() => html(page("bb02")));
  await r.cache.put(PAGE_KEY, html(page("aa01")));
  assert.equal(await open(r), page("aa01"));
  await settle(r);
  assert.equal(await (await r.cache.match(PAGE_KEY))?.text(), page("bb02"));
  assert.deepEqual(r.told, [UPDATED]);
});

test("the same version with different page text (Cloudflare's script) is left alone", async () => {
  await assertUntold(() => html(`${page("aa01")}<script>cf()</script>`));
});

test("saving a new version drops the bundles it no longer uses and keeps the ones it does", async () => {
  const r = rig(() => html(page("bb02", ["/assets/b-2.png"])));
  await r.cache.put(PAGE_KEY, html(page("aa01", ["/assets/a-1.png", "/assets/b-2.png"])));
  await r.cache.put("/assets/a-1.png", new Response("a"));
  await r.cache.put("/assets/b-2.png", new Response("b"));
  await open(r);
  await settle(r);
  assert.equal(r.cache.has("/assets/a-1.png"), false);
  assert.equal(r.cache.has("/assets/b-2.png"), true);
  assert.equal(r.cache.has(PAGE_KEY), true);
});

test("a failed fetch is never saved, and the saved page stays", async () => {
  await assertUntold(() => html("down", 502));
});

test("with nothing saved, a failed fetch is shown as it came and nothing is saved", async () => {
  const r = rig(() => html("down", 502));
  const response = await servePage(r.deps, new Request(PAGE_URL), () => undefined);
  assert.equal(response.status, 502);
  assert.equal(r.cache.entries.size, 0);
});

test("a page without a version stamp is shown but never saved", async () => {
  const r = rig(() => html("<!doctype html><title>gate</title>"));
  assert.equal(await open(r), "<!doctype html><title>gate</title>");
  assert.equal(r.cache.entries.size, 0);
});

test("the saved page carries no cookie, encoding or length from the fetch", async () => {
  const headers = { "content-type": "text/html", "set-cookie": "tx42_join=ABCD", "content-encoding": "br" };
  const r = rig(() => new Response(page("aa01"), { headers }));
  await open(r);
  const saved = await r.cache.match(PAGE_KEY);
  for (const name of ["set-cookie", "content-encoding", "content-length"]) {
    assert.equal(saved?.headers.get(name), null, name);
  }
  assert.equal(saved?.headers.get("content-type"), "text/html");
});

test("a page the fetch reached through a redirect is saved and shown as not redirected", async () => {
  const r = rig(() => {
    const response = html(page("aa01"));
    Object.defineProperty(response, "redirected", { value: true });
    return response;
  });
  const shown = await servePage(r.deps, new Request(PAGE_URL), () => undefined);
  assert.equal(shown.redirected, false);
  assert.equal((await r.cache.match(PAGE_KEY))?.redirected, false);
});

test("part of a file is never saved", async () => {
  const r = rig(() => new Response("part", { status: 206 }));
  assert.equal((await serveAsset(r.deps, new Request(`${ORIGIN}/assets/song-1.mp3`))).status, 206);
  assert.equal(r.cache.entries.size, 0);
});

test("a saved bundle is answered from the cache without the network", async () => {
  const r = rig(() => new Response("network"));
  await r.cache.put("/assets/a-1.png", new Response("saved"));
  const response = await serveAsset(r.deps, new Request(`${ORIGIN}/assets/a-1.png`));
  assert.equal(await response.text(), "saved");
  assert.deepEqual(r.fetched, []);
});

test("a bundle not yet saved is fetched and saved; a failed one is not saved", async () => {
  const r = rig((url) => (url.endsWith("a-1.png") ? new Response("fresh") : new Response("gone", { status: 404 })));
  assert.equal(await (await serveAsset(r.deps, new Request(`${ORIGIN}/assets/a-1.png`))).text(), "fresh");
  assert.equal(r.cache.has("/assets/a-1.png"), true);
  assert.equal((await serveAsset(r.deps, new Request(`${ORIGIN}/assets/b-2.png`))).status, 404);
  assert.equal(r.cache.has("/assets/b-2.png"), false);
});

test("Check for Updates saves a newer page and answers its version; the same version saves nothing", async () => {
  let version = "aa01";
  const r = rig(() => html(page(version)));
  await open(r);
  assert.equal(await checkPage(r.deps, PAGE_URL), "aa01");
  assert.deepEqual(r.told, [], "nothing new, nothing told");
  version = "bb02";
  assert.equal(await checkPage(r.deps, PAGE_URL), "bb02");
  assert.equal(versionOf((await (await r.cache.match(PAGE_KEY))?.text()) ?? ""), "bb02", "the reload opens it");
  assert.deepEqual(r.told, [UPDATED]);
});

test("Check for Updates answers null when the page can't be fetched", async () => {
  const r = rig(() => html("down", 503));
  assert.equal(await checkPage(r.deps, PAGE_URL), null);
  assert.equal(r.cache.entries.size, 0);
});
