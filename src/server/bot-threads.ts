// The server's bot threads (R-043): worker threads running bot-worker.ts, one fewer than the machine's processors (at
// least one, at most four), so bots think while the main thread keeps serving every room. A thread that can't start or
// dies is dropped (host/threads.ts); with none left, bots think on the main thread as before.

import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import type { Log } from "../host/sources.ts";
import { realTimers } from "../host/sources.ts";
import type { BotReply, BotThread } from "../host/threads.ts";
import { ThreadThinker } from "../host/threads.ts";

const ENTRY = new URL("./bot-worker.ts", import.meta.url);

/** One worker thread as a bot thread. */
function workerThread(): BotThread {
  const worker = new Worker(ENTRY);
  worker.unref();
  let stopped = false;
  return {
    post: (ask) => worker.postMessage(ask),
    listen(reply, failed) {
      worker.on("message", (message: BotReply) => reply(message));
      worker.on("error", (err: unknown) => {
        if (!stopped) failed(err instanceof Error ? err.message : String(err));
      });
      worker.on("exit", (code: number) => {
        if (!stopped) failed(`the thread exited with code ${code}`);
      });
    },
    stop() {
      stopped = true;
      void worker.terminate();
    },
  };
}

/** How many bot threads the server runs on this machine. */
export function threadCount(): number {
  return Math.max(1, Math.min(4, availableParallelism() - 1));
}

/** The server's thinker: `count` bot threads, less any that could not be started. */
export function botThreads(log: Log, count = threadCount()): ThreadThinker {
  const threads: BotThread[] = [];
  for (let i = 0; i < count; i++) {
    try {
      threads.push(workerThread());
    } catch (err) {
      log(`a bot thread could not start: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return new ThreadThinker(threads, log, realTimers);
}
