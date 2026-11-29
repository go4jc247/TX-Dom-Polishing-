// The page's side of the service worker: registers it, and calls `onUpdated` when it saved a newer version of the
// page, which the next load will show.

import { UPDATED } from "./offline.ts";

export function linkWorker(onUpdated: () => void): void {
  const workers = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (workers === undefined) return;
  workers.addEventListener("message", (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (typeof data === "object" && data !== null && (data as { t?: unknown }).t === UPDATED.t) onUpdated();
  });
  workers.register("/sw.js").catch(() => undefined);
}
