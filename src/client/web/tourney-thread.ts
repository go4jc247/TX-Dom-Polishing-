// The bot tournament's thread (R-099): a Web Worker running tourney-worker.ts, whose bundle the build puts into the
// page as TOURNEY_WORKER_SOURCE (tools/build.ts). None where a worker can't start (no bundle, as in tests, or a browser
// that refuses it): the tournament then doesn't run.

import type { TourneyAsk, TourneyReply } from "../../host/tourney.ts";

declare const TOURNEY_WORKER_SOURCE: string | undefined;

export type { TourneyAsk, TourneyReply };

/** One tournament thread, as the page gives it. */
export interface TourneyThread {
  post(ask: TourneyAsk): void;
  /** `reply` gets each answer; `failed` is called when the thread dies. */
  listen(reply: (reply: TourneyReply) => void, failed: (why: string) => void): void;
  stop(): void;
}

/** A new tournament thread, or null where none can start. */
export function tourneyThread(): TourneyThread | null {
  if (typeof TOURNEY_WORKER_SOURCE !== "string" || typeof Worker !== "function") return null;
  let worker: Worker;
  try {
    worker = new Worker(URL.createObjectURL(new Blob([TOURNEY_WORKER_SOURCE], { type: "text/javascript" })));
  } catch {
    return null;
  }
  return {
    post: (ask) => worker.postMessage(ask),
    listen(reply, failed) {
      worker.addEventListener("message", (event: MessageEvent<TourneyReply>) => reply(event.data));
      worker.addEventListener("error", (event) => failed(event.message || "the tournament worker failed"));
    },
    stop: () => worker.terminate(),
  };
}
