// Watching a study game on the table (bot analysis): the replay transport answers create with the room, then sends
// seat 0's updates one at a time, paced as single player's bots are.

import assert from "node:assert/strict";
import { test } from "node:test";
import { ReplayTransport } from "../../../../src/client/net/replay-transport.ts";
import type { ServerMessage } from "../../../../src/protocol/messages.ts";
import { PACING } from "../../../../src/host/pacing.ts";

test("a replay sends its updates one at a time, waiting as a bot would, with a longer wait after a trick", async () => {
  const waits: number[] = [];
  const queue: (() => void)[] = [];
  const later = (ms: number, run: () => void): (() => void) => {
    waits.push(ms);
    queue.push(run);
    return () => undefined;
  };
  const got: ServerMessage[] = [];
  const t = new ReplayTransport({ game: "tn51", id: 2693, deal: 5, level: 34, choice: "3" }, later);
  t.start({
    open: () => t.send({ t: "create", game: "tn51", name: "You", options: {} as never }),
    message: (m) => got.push(m),
    down: () => undefined,
  });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(
    got.slice(0, 2).map((m) => m.t),
    ["joined", "room"],
  );
  assert.equal(got.filter((m) => m.t === "update").length, 1, "only the deal so far");
  while (queue.length > 0) queue.shift()?.();
  const updates = got.filter((m) => m.t === "update");
  assert.ok(updates.length > 10);
  assert.ok(waits.every((w) => w === PACING.botMs || w === PACING.afterTrickMs));
  assert.ok(waits.includes(PACING.afterTrickMs));
  // Numbered on from each other, so the table takes each as following the last.
  updates.reduce((n, m) => (m.t === "update" ? (assert.equal(m.n, n), n + m.events.length) : n), 0);
});

test("a stopped replay sends nothing more", async () => {
  const queue: (() => void)[] = [];
  const got: ServerMessage[] = [];
  const t = new ReplayTransport(
    { game: "moon", id: 15, deal: 5, level: 4, choice: "0" },
    (_ms, run) => (queue.push(run), () => undefined),
  );
  t.start({
    open: () => t.send({ t: "create", game: "moon", name: "You", options: {} as never }),
    message: (m) => got.push(m),
    down: () => undefined,
  });
  await new Promise((r) => setTimeout(r, 10));
  t.stop();
  const before = got.length;
  while (queue.length > 0) queue.shift()?.();
  assert.equal(got.length, before);
});

test("the replay's speed button cycles Slow, Normal and Fast, which scale the waits", async () => {
  const waits: number[] = [];
  const queue: (() => void)[] = [];
  const t = new ReplayTransport({ game: "tn51", id: 2693, deal: 5, level: 34, choice: "3" }, (ms, run) => {
    waits.push(ms);
    queue.push(run);
    return () => undefined;
  });
  assert.equal(t.speedName, "Normal");
  t.start({
    open: () => t.send({ t: "create", game: "tn51", name: "You", options: {} as never }),
    message: () => undefined,
    down: () => undefined,
  });
  await new Promise((r) => setTimeout(r, 10));
  t.cycleSpeed();
  assert.equal(t.speedName, "Fast");
  queue.shift()?.();
  assert.equal(waits.at(-1), PACING.botMs / 2);
  t.cycleSpeed();
  assert.equal(t.speedName, "Slow");
  queue.shift()?.();
  assert.equal(waits.at(-1), PACING.botMs * 2);
});
