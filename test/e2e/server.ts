// The server an end-to-end test plays against: the client built fresh into a temporary folder, rooms kept in another,
// on a free port. It is put together as src/server/app.ts does it, but its rooms draw their join codes, seat tokens
// and deals from a fixed seed (the Randomness the room host already takes), so every run deals the same hands.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Seed } from "../../src/engine/rng.ts";
import { next, seedRng } from "../../src/engine/rng.ts";
import { Rooms } from "../../src/host/rooms.ts";
import type { Randomness } from "../../src/host/sources.ts";
import { realTimers } from "../../src/host/sources.ts";
import { JOIN_CODE_LENGTH, JOIN_CODE_LETTERS } from "../../src/protocol/parse.ts";
import { botThreads } from "../../src/server/bot-threads.ts";
import { loadConfig } from "../../src/server/config.ts";
import { DiskStore } from "../../src/server/disk-store.ts";
import { startServer } from "../../src/server/server.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

export interface E2eServer {
  readonly url: string;
  /** Lines the server logged: a test that fails shows them. */
  readonly logs: string[];
  stop(): Promise<void>;
}

/** Codes, tokens and deal seeds from one sfc32 stream: the same numbers, in the order the rooms ask for them. */
export function seededRandomness(seed: Seed): Randomness {
  let state = seedRng(seed);
  const draw = (): number => {
    const [drawn, after] = next(state);
    state = after;
    return drawn;
  };
  const letter = (): string => JOIN_CODE_LETTERS.charAt(draw() % JOIN_CODE_LETTERS.length);
  return {
    seed: () => [draw(), draw(), draw(), draw()],
    token: () => Array.from({ length: 4 }, () => draw().toString(16).padStart(8, "0")).join(""),
    code: () => Array.from({ length: JOIN_CODE_LENGTH }, letter).join(""),
  };
}

/** Builds the client (tools/build.ts) into a new temporary folder and returns it. */
function buildClient(): string {
  const dir = mkdtempSync(join(tmpdir(), "tx-dom-e2e-dist-"));
  execFileSync(process.execPath, [join(ROOT, "tools", "build.ts"), dir], { cwd: ROOT, stdio: "pipe" });
  return dir;
}

/** A fresh build served on a free port, with an empty rooms folder; `stop` shuts it and removes both folders. */
export async function startE2eServer(seed: Seed): Promise<E2eServer> {
  const distDir = buildClient();
  const dataDir = mkdtempSync(join(tmpdir(), "tx-dom-e2e-data-"));
  const logs: string[] = [];
  const log = (line: string): void => {
    logs.push(line);
  };
  const config = { ...loadConfig({ PORT: "0" }, ROOT), dataDir, distDir };
  const store = new DiskStore(dataDir, config.saveDelayMs, realTimers, log);
  const deps = { timers: realTimers, random: seededRandomness(seed), pacing: config.pacing, store, log };
  const thinker = botThreads(log);
  const rooms = new Rooms({ ...deps, thinker });
  const server = await startServer(config, { rooms, now: () => performance.now(), log });
  return {
    url: `http://127.0.0.1:${server.port}/`,
    logs,
    async stop() {
      await server.close();
      rooms.stop();
      thinker.stop();
      store.flush();
      rmSync(distDir, { recursive: true, force: true });
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}
