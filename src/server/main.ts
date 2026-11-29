// Starts the server with its settings from the environment. On SIGINT, SIGTERM, SIGHUP (the console window closed)
// or SIGBREAK it shuts down (sockets cut, every waiting room change written) and exits; a restart loads the rooms
// back. A process killed without a signal loses at most the last moments of changes, and clients start again from the
// view they are sent (docs/REBUILD.md, Protocol).

import type { App } from "./app.ts";
import { startApp } from "./app.ts";
import { loadConfig } from "./config.ts";

const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const;

function log(line: string): void {
  console.log(`${new Date().toISOString()} ${line}`);
}

function stopOnSignals(app: App): void {
  let stopping = false;
  const stop = (signal: string): void => {
    if (stopping) return;
    stopping = true;
    log(`${signal}: stopping`);
    app.stop().then(
      () => process.exit(0),
      (err: unknown) => {
        log(`shutdown failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        process.exit(1);
      },
    );
  };
  for (const signal of SIGNALS) process.on(signal, (name: string) => stop(name));
}

stopOnSignals(await startApp(loadConfig(process.env, process.cwd()), log));
