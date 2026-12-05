// The page's side of the service worker: registers it, calls `onUpdated` when it saved a newer version of the page,
// which the next load will show, and checks for a newer version when the player asks (Check for Updates).

import { CHECK, UPDATED, versionOf } from "./offline.ts";

/** What a check found: a newer version (the page reloads into it), none, or the site couldn't be reached. */
export type UpdateCheck = "updated" | "current" | "failed";

/** How long to wait for the worker's answer before asking the site directly. */
const WORKER_WAIT_MS = 8000;

export function linkWorker(onUpdated: () => void): void {
  const workers = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (workers === undefined) return;
  workers.addEventListener("message", (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (typeof data === "object" && data !== null && (data as { t?: unknown }).t === UPDATED.t) onUpdated();
  });
  workers.register("/sw.js").catch(() => undefined);
}

/** The version stamp of the page showing (tools/page.ts puts it there). */
export function pageVersion(page: Document): string {
  return page.querySelector('meta[name="tx42-version"]')?.getAttribute("content") ?? "";
}

/** The page's version number people read ("15.12"), or "" when the build couldn't count it. */
export function pageLabel(page: Document): string {
  return page.querySelector('meta[name="tx42-label"]')?.getAttribute("content") ?? "";
}

/** The newest version, as the worker saves it; null when it doesn't answer. */
function askWorker(worker: ServiceWorker): Promise<string | null> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), WORKER_WAIT_MS);
    channel.port1.onmessage = (event: MessageEvent<unknown>) => {
      clearTimeout(timer);
      const version = (event.data as { version?: unknown } | null)?.version;
      resolve(typeof version === "string" ? version : null);
    };
    worker.postMessage({ ...CHECK, url: location.href }, [channel.port2]);
  });
}

/** The newest version, from the site itself, past every cache. */
async function askSite(): Promise<string | null> {
  const response = await fetch(location.href, { cache: "no-store" });
  return response.ok ? versionOf(await response.text()) : null;
}

/**
 * Checks for a newer version of the page. The worker fetches and saves it, so the reload opens it; with no worker
 * (or one too old to answer), the site is asked directly and the reload fetches it.
 */
export async function checkForUpdate(): Promise<UpdateCheck> {
  try {
    const worker = (navigator.serviceWorker as ServiceWorkerContainer | undefined)?.controller ?? null;
    const latest = (worker === null ? null : await askWorker(worker)) ?? (await askSite());
    if (latest === null) return "failed";
    if (latest === pageVersion(document)) return "current";
    location.reload();
    return "updated";
  } catch {
    return "failed";
  }
}
