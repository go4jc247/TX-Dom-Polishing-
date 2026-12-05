// The server's bot threads (R-043) are real worker threads: a view sent to one comes back with the bot's own move.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import type { Action } from "../../../src/engine/games.ts";
import { botThreads, threadCount } from "../../../src/server/bot-threads.ts";
import { firstView } from "../host/harness.ts";

test("a worker thread answers a seat's view with the bot's move", async () => {
  const logs: string[] = [];
  const thinker = botThreads((line) => logs.push(line), 2);
  try {
    assert.equal(thinker.threads, 2);
    const view = firstView();
    const action = await new Promise<Action | null>((resolve) => thinker.think(view, resolve));
    assert.deepEqual(action, chooseAction(view));
    assert.deepEqual(logs, []);
  } finally {
    thinker.stop();
  }
});

test("the server runs between one and four bot threads", () => {
  const count = threadCount();
  assert.ok(count >= 1 && count <= 4);
});
