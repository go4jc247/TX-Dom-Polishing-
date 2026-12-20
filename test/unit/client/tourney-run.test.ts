// The bot tournament in the background (R-099): as many threads as the level asks, a mini game each and the next as
// each finishes, paused while the page's bots think, the level and standings kept on the device.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Result } from "../../../src/engine/ai/tournament.ts";
import { TourneyRun } from "../../../src/client/tourney-run.ts";
import type { TourneyAsk, TourneyReply, TourneyThread } from "../../../src/client/web/tourney-thread.ts";
import { MapStorage } from "./fakes.ts";

class FakeThread implements TourneyThread {
  readonly asked: TourneyAsk[] = [];
  stopped = false;
  #reply: (r: TourneyReply) => void = () => {};
  post(ask: TourneyAsk): void {
    this.asked.push(ask);
  }
  listen(reply: (r: TourneyReply) => void): void {
    this.#reply = reply;
  }
  stop(): void {
    this.stopped = true;
  }
  answer(result: Result): void {
    this.#reply({ t: "done", result });
  }
  get jobs(): TourneyAsk[] {
    return this.asked.filter((a) => a.t === "job");
  }
}

function started(cores = 3): { run: TourneyRun; threads: FakeThread[]; storage: MapStorage } {
  const threads: FakeThread[] = [];
  const storage = new MapStorage();
  const run = new TourneyRun(
    storage,
    () => {
      const t = new FakeThread();
      threads.push(t);
      return t;
    },
    cores,
  );
  return { run, threads, storage };
}

test("off by default: no threads; Full starts one per spare core, each given a mini game, Light one that rests", () => {
  const { run, threads } = started(3);
  assert.equal(run.level, "off");
  assert.equal(threads.length, 0);
  run.level = "full";
  assert.equal(run.threads, 2);
  for (const t of threads) assert.equal(t.jobs.length, 1);
  run.level = "light";
  assert.ok(threads.slice(0, 2).every((t) => t.stopped));
  assert.deepEqual(threads[2]?.asked[0], { t: "light", on: true });
});

test("a finished mini game goes into the standings and the thread gets the next; the page's bots pause it", () => {
  const { run, threads } = started();
  run.level = "medium";
  const thread = threads[0];
  assert.ok(thread !== undefined);
  const job = thread.jobs[0];
  assert.ok(job?.t === "job");
  const result: Result =
    job.job.game === "moon"
      ? { kind: "moon", game: "moon", i: job.job.i, who: job.job.who, scores: [3, 1, 0], hands: [] }
      : {
          kind: "pair",
          game: job.job.game,
          i: job.job.i,
          who: job.job.who,
          marks: [1, 0],
          points: [30, 12],
          hands: [],
        };
  thread.answer(result);
  assert.equal(run.standings[job.job.game].games, 1);
  assert.equal(thread.jobs.length, 2);
  run.idle(false);
  assert.equal(run.paused, true);
  assert.deepEqual(thread.asked.at(-1), { t: "pause" });
  run.idle(true);
  assert.deepEqual(thread.asked.at(-1), { t: "resume" });
});

test("the level and the standings are kept on the device", () => {
  const { run, threads, storage } = started();
  run.level = "medium";
  const ask = threads[0]?.jobs[0];
  assert.ok(ask?.t === "job");
  threads[0]?.answer({ kind: "moon", game: "moon", i: ask.job.i, who: [0, 1, 2], scores: [1, 0, 0], hands: [] });
  run.save();
  const again = new TourneyRun(storage, () => null, 3);
  assert.equal(again.level, "medium");
  assert.equal(again.standings.moon.games + again.standings.t42.games + again.standings.tn51.games, 1);
  assert.equal(again.threads, 0, "no thread could start");
});

test("games switched off aren't played, and the choice is kept on the device", () => {
  const { run, threads, storage } = started(5);
  run.setGame("t42", false);
  run.setGame("moon", false);
  run.level = "full";
  const games = threads.filter((t) => !t.stopped).flatMap((t) => t.jobs.map((a) => (a.t === "job" ? a.job.game : "")));
  assert.ok(games.length > 1);
  assert.ok(games.every((g) => g === "tn51"));
  run.setGame("tn51", false);
  assert.deepEqual(run.games, ["tn51"], "the last game on stays on");
  const again = new TourneyRun(storage, () => null, 5);
  assert.deepEqual(again.games, ["tn51"]);
});

test("a reset of some games keeps the others", () => {
  const { run } = started();
  run.standings.t42.games = 4;
  run.standings.tn51.games = 6;
  run.reset(["tn51"]);
  assert.deepEqual([run.standings.t42.games, run.standings.tn51.games], [4, 0]);
  run.reset();
  assert.equal(run.standings.t42.games, 0);
});
