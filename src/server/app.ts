// The server put together: the rooms folder, the bot threads, the room registry opened with the rooms saved there, and
// the HTTP and WebSocket server. main.ts starts it from the environment; the tests start the same thing on a free port.

import { HistoryStore } from "../host/history.ts";
import { Rooms } from "../host/rooms.ts";
import type { Log } from "../host/sources.ts";
import { cryptoRandomness, realTimers } from "../host/sources.ts";
import { botThreads } from "./bot-threads.ts";
import type { ServerConfig } from "./config.ts";
import { DiskStore } from "./disk-store.ts";
import { historyFiles, servedVersion } from "./history-files.ts";
import { startServer } from "./server.ts";

export interface App {
  /** The port it listens on (the one picked, when the config asked for 0). */
  readonly port: number;
  /**
   * Shuts down: stops taking messages and cuts every socket without telling the rooms, cancels every room's timers,
   * then writes every waiting change. Calling it again waits for the same shutdown.
   */
  stop(): Promise<void>;
}

export async function startApp(config: ServerConfig, log: Log): Promise<App> {
  const disk = new DiskStore(config.dataDir, config.saveDelayMs, realTimers, log);
  // Each finished game also goes into the history (R-086).
  const place = { version: servedVersion(config.distDir), where: "online" as const, now: () => Date.now() };
  const store = new HistoryStore(disk, place, historyFiles(config.dataDir, log));
  const thinker = botThreads(log);
  const rooms = new Rooms({ timers: realTimers, random: cryptoRandomness, pacing: config.pacing, store, log, thinker });
  const records = disk.loadAll();
  rooms.restore(records);
  const server = await startServer(config, { rooms, now: () => performance.now(), log });
  log(`listening on http://${config.host}:${server.port}, ${rooms.size} of ${records.length} saved rooms open`);
  let stopped: Promise<void> | null = null;
  const shutDown = async (): Promise<void> => {
    await server.close();
    rooms.stop();
    thinker.stop();
    disk.flush();
  };
  return {
    port: server.port,
    stop: () => (stopped ??= shutDown()),
  };
}
