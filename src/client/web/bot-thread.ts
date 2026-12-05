// The page's thinker (R-043): one Web Worker running bot-worker.ts, whose bundle the build puts into the page as
// BOT_WORKER_SOURCE (tools/build.ts), so it starts from the page itself, online or not. Where a worker can't start (no
// bundle, as in tests, or a browser that refuses it) or dies, bots think on the page's own thread as before.

import type { Log } from "../../host/sources.ts";
import { realTimers } from "../../host/sources.ts";
import type { BotReply, BotThread } from "../../host/threads.ts";
import { ThreadThinker } from "../../host/threads.ts";

declare const BOT_WORKER_SOURCE: string | undefined;

/** A Web Worker running `source`, as a bot thread. */
function webWorker(source: string): BotThread {
  const worker = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })));
  let stopped = false;
  const stop = (): void => {
    stopped = true;
    worker.terminate();
  };
  return {
    post: (ask) => worker.postMessage(ask),
    listen(reply, failed) {
      // Either ends the worker: what it still answers would find nothing waiting.
      const fail = (why: string): void => {
        if (stopped) return;
        stop();
        failed(why);
      };
      worker.addEventListener("message", (event: MessageEvent<BotReply>) => reply(event.data));
      worker.addEventListener("error", (event) => fail(event.message || "the bot worker failed"));
      worker.addEventListener("messageerror", () => fail("a reply from the bot worker could not be read"));
    },
    stop,
  };
}

/** The page's thinker: a bot worker when one starts, else thinking inline. */
export function pageThinker(log: Log): ThreadThinker {
  const threads: BotThread[] = [];
  if (typeof BOT_WORKER_SOURCE === "string" && typeof Worker === "function") {
    try {
      threads.push(webWorker(BOT_WORKER_SOURCE));
    } catch (err) {
      log(`the bot worker could not start: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return new ThreadThinker(threads, log, realTimers);
}
