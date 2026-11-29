// The service worker, bundled on its own to /sw.js: wires offline.ts to the browser. It takes over at once, so a new
// worker serves the next load.
//
// TypeScript's worker types can't be loaded beside the page's (both define `self`), so the few parts used are typed
// here.

import type { CacheLike, WorkerDeps } from "./offline.ts";
import { routeOf, serveAsset, servePage } from "./offline.ts";

interface ExtendableEvent extends Event {
  waitUntil(work: Promise<unknown>): void;
}

interface FetchEvent extends ExtendableEvent {
  readonly request: Request;
  respondWith(response: Promise<Response>): void;
}

interface WorkerScope {
  readonly location: { readonly origin: string };
  readonly clients: {
    claim(): Promise<void>;
    matchAll(options: { type: "window" }): Promise<readonly { postMessage(message: unknown): void }[]>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: "install" | "activate", listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: "fetch", listener: (event: FetchEvent) => void): void;
}

const scope = globalThis as unknown as WorkerScope;
const CACHE = "tx42";

const deps: WorkerDeps = {
  cache: async () => (await caches.open(CACHE)) as CacheLike,
  fetch: (input) => fetch(input),
  tell: async (message) => {
    for (const client of await scope.clients.matchAll({ type: "window" })) client.postMessage(message);
  },
};

scope.addEventListener("install", (event) => event.waitUntil(scope.skipWaiting()));
scope.addEventListener("activate", (event) => event.waitUntil(scope.clients.claim()));
scope.addEventListener("fetch", (event) => {
  const { request } = event;
  const info = { url: request.url, method: request.method, mode: request.mode, range: request.headers.has("range") };
  const route = routeOf(info, scope.location.origin);
  if (route === "page") event.respondWith(servePage(deps, request, (work) => event.waitUntil(work)));
  else if (route === "asset") event.respondWith(serveAsset(deps, request));
});
