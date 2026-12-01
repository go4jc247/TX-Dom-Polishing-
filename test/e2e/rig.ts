// What a test file shares: one server, started on its seed before the file's tests, and one Chromium, both shut after.

import { after, before } from "node:test";
import type { Browser } from "playwright";
import { chromium } from "playwright";
import type { Seed } from "../../src/engine/rng.ts";
import type { E2eServer } from "./server.ts";
import { startE2eServer } from "./server.ts";

export interface Rig {
  readonly server: E2eServer;
  readonly browser: Browser;
}

/** Registers the file's before and after hooks; the rig it gives is ready once the tests run. */
export function rigFor(seed: Seed): () => Rig {
  let rig: Rig | null = null;
  before(async () => {
    rig = { server: await startE2eServer(seed), browser: await chromium.launch() };
  });
  after(async () => {
    await rig?.browser.close();
    await rig?.server.stop();
  });
  return () => {
    if (rig === null) throw new Error("the rig starts in the file's before hook");
    return rig;
  };
}
