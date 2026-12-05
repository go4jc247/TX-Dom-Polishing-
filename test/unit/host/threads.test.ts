// Bots thinking on other threads (R-043): each view goes to the thread with the fewest open, a thread that dies has its
// open views thought through elsewhere (a cancel still reaching them), and with no thread left bots think inline.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import type { Action } from "../../../src/engine/games.ts";
import type { BotAsk, BotReply, BotThread } from "../../../src/host/threads.ts";
import { ANSWER_DEADLINE_MS, answerAsk, ThreadThinker } from "../../../src/host/threads.ts";
import { FakeClock, firstView } from "./harness.ts";

/** A thread that answers only when the test says so. */
class FakeThread implements BotThread {
  readonly asks: BotAsk[] = [];
  stopped = false;
  #reply: (reply: BotReply) => void = () => {};
  #failed: (why: string) => void = () => {};

  post(ask: BotAsk): void {
    this.asks.push(ask);
  }
  listen(reply: (reply: BotReply) => void, failed: (why: string) => void): void {
    this.#reply = reply;
    this.#failed = failed;
  }
  stop(): void {
    this.stopped = true;
  }
  /** Answers every open ask, as the real thread would. */
  answerAll(): void {
    for (const ask of this.asks.splice(0)) this.#reply(answerAsk(ask));
  }
  reply(reply: BotReply): void {
    this.#reply(reply);
  }
  die(): void {
    this.#failed("it died");
  }
}

function setUp(count: number): { threads: FakeThread[]; thinker: ThreadThinker; logs: string[]; clock: FakeClock } {
  const threads = Array.from({ length: count }, () => new FakeThread());
  const logs: string[] = [];
  const clock = new FakeClock();
  return { threads, thinker: new ThreadThinker(threads, (line) => logs.push(line), clock), logs, clock };
}

/** Collects what each think answers. */
function answers(): { got: (Action | null)[]; done: (action: Action | null) => void } {
  const got: (Action | null)[] = [];
  return { got, done: (action) => got.push(action) };
}

test("each view goes to the thread with the fewest open, and its answer comes back", () => {
  const { threads, thinker } = setUp(2);
  const view = firstView();
  const { got, done } = answers();
  thinker.think(view, done);
  thinker.think(view, done);
  thinker.think(view, done);
  assert.deepEqual(
    threads.map((thread) => thread.asks.length),
    [2, 1],
  );
  threads[1]?.answerAll();
  thinker.think(view, done);
  assert.equal(threads[1]?.asks.length, 1, "the thread that answered is the freest again");
  for (const thread of threads) thread.answerAll();
  assert.equal(got.length, 4);
  for (const action of got) assert.deepEqual(action, chooseAction(view));
});

test("a cancelled think gets no answer", () => {
  const { threads, thinker } = setUp(1);
  const { got, done } = answers();
  const cancel = thinker.think(firstView(), done);
  cancel();
  threads[0]?.answerAll();
  assert.deepEqual(got, []);
});

test("a thread that dies has its open views thought through on another, and a cancel follows them there", () => {
  const { threads, thinker, logs } = setUp(2);
  const [first, second] = threads;
  if (first === undefined || second === undefined) throw new Error("two threads");
  const view = firstView();
  const kept = answers();
  const dropped = answers();
  thinker.think(view, kept.done);
  const cancel = thinker.think(view, dropped.done);
  thinker.think(view, kept.done);
  assert.equal(first.asks.length, 2);
  first.die();
  assert.equal(thinker.threads, 1);
  assert.ok(logs.some((line) => line.includes("it died")));
  assert.equal(second.asks.length, 3, "both of the dead thread's views are re-sent");
  cancel();
  second.answerAll();
  assert.equal(kept.got.length, 2);
  assert.deepEqual(dropped.got, [], "the cancel reached the view after it was re-sent");
});

test("with no thread left a bot thinks inline", () => {
  const { threads, thinker } = setUp(1);
  threads[0]?.die();
  const view = firstView();
  const { got, done } = answers();
  thinker.think(view, done);
  assert.deepEqual(got, [chooseAction(view)], "answered at once");
  const none = new ThreadThinker([], () => {}, new FakeClock());
  none.think(view, done);
  assert.equal(got.length, 2);
});

test("a thread whose bot failed to think logs why and answers no move", () => {
  const { threads, thinker, logs } = setUp(1);
  const { got, done } = answers();
  thinker.think(firstView(), done);
  const id = threads[0]?.asks[0]?.id ?? 0;
  threads[0]?.reply({ id, failed: "Error: boom" });
  assert.deepEqual(got, [null]);
  assert.ok(logs.some((line) => line.includes("boom")));
});

test("a cancelled think keeps its thread busy till it answers, and is not sent again when the thread dies", () => {
  const { threads, thinker } = setUp(2);
  const [first, second] = threads;
  if (first === undefined || second === undefined) throw new Error("two threads");
  const view = firstView();
  const dropped = answers();
  const kept = answers();
  thinker.think(view, dropped.done)();
  thinker.think(view, kept.done);
  assert.deepEqual(
    [first.asks.length, second.asks.length],
    [1, 1],
    "the cancelled think's thread still counts as busy",
  );
  first.die();
  assert.equal(second.asks.length, 1, "nothing re-sent for the cancelled think");
  second.answerAll();
  assert.equal(kept.got.length, 1);
  assert.deepEqual(dropped.got, []);
});

test("a thread with no answer by the deadline is ended, and its views are thought through elsewhere", () => {
  const { threads, thinker, logs, clock } = setUp(1);
  const view = firstView();
  const { got, done } = answers();
  thinker.think(view, done);
  clock.advance(ANSWER_DEADLINE_MS - 1);
  assert.deepEqual(got, []);
  clock.advance(1);
  assert.equal(threads[0]?.stopped, true);
  assert.equal(thinker.threads, 0);
  assert.deepEqual(got, [chooseAction(view)], "thought through inline, the only thread gone");
  assert.ok(logs.some((line) => line.includes("no answer")));
});

test("an answer in time clears its deadline", () => {
  const { threads, thinker, clock } = setUp(1);
  thinker.think(firstView(), () => {});
  threads[0]?.answerAll();
  clock.advance(ANSWER_DEADLINE_MS * 2);
  assert.equal(thinker.threads, 1);
});

test("a view that can't be sent is thought through inline, and the thread stays", () => {
  const { threads, thinker, logs } = setUp(1);
  const thread = threads[0];
  if (thread === undefined) throw new Error("one thread");
  thread.post = () => {
    throw new Error("could not be cloned");
  };
  const view = firstView();
  const { got, done } = answers();
  thinker.think(view, done);
  assert.deepEqual(got, [chooseAction(view)]);
  assert.equal(thinker.threads, 1);
  assert.ok(logs.some((line) => line.includes("could not be cloned")));
});

test("stopping ends every thread, and later views are thought through inline", () => {
  const { threads, thinker } = setUp(2);
  thinker.stop();
  assert.ok(threads.every((thread) => thread.stopped));
  const { got, done } = answers();
  thinker.think(firstView(), done);
  assert.equal(got.length, 1);
  assert.ok(threads.every((thread) => thread.asks.length === 0));
});
