// The Texas Moon bidding tuner (John, 2026-12-11): rounds that wait for each other and pass on what they learned, a
// brain that bids for the best chance of winning the game, and its results file.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Seat } from "../../../src/engine/seats.ts";
import type { Brain } from "../../../src/study/moon-tune-brain.ts";
import {
  bestChoice,
  BINS,
  brainFrom,
  ODDS_SIZE,
  realChance,
  worthOf,
  WORTH_SIZE,
} from "../../../src/study/moon-tune-brain.ts";
import {
  addTune,
  brainBefore,
  fromTuneCsv,
  NO_TUNE,
  playTune,
  SLOTS,
  tuneCsv,
  tuneSummary,
} from "../../../src/study/moon-tune.ts";
import type { Done, Job, StudyThread, Tallies } from "../../../src/study/runner.ts";
import { Runner } from "../../../src/study/runner.ts";

const zeros = (n: number): number[] => Array.from({ length: n }, () => 0);

/** A brain that has seen shoots the formula rates 90% made 70% of 1,000 times, and nothing else. */
function seenBrain(): Brain {
  const odds = zeros(ODDS_SIZE);
  odds[(4 * BINS + 9) * 2] = 700;
  odds[(4 * BINS + 9) * 2 + 1] = 1000;
  return { odds, worth: zeros(WORTH_SIZE), passed: zeros(WORTH_SIZE) };
}

test("the real odds replace the formula's once enough hands are seen; a won or lost game is certain", () => {
  const brain = seenBrain();
  assert.ok(Math.abs(realChance(brain, 4, 0.95) - 0.7) < 0.01, "a 95% shoot is really about 70%");
  assert.ok(Math.abs(realChance(brain, 1, 0.8) - 0.8) < 1e-9, "with nothing seen, the formula's own");
  assert.equal(worthOf(brain, 21, 10), 1);
  assert.equal(worthOf(brain, 5, 21), 0);
  assert.ok(worthOf(brain, 15, 0) > worthOf(brain, 0, 15));
});

test("far behind the bot takes a Hail Mary shoot it would turn down when ahead (John)", () => {
  const brain = seenBrain();
  const choices = [
    { bid: null, judged: 0 },
    { bid: { tricks: 5, shoot: false }, judged: 0.9 },
    { bid: { tricks: 7, shoot: true }, judged: 0.45 },
  ];
  const me = 0 as Seat;
  // At 0 with the others at 18 and 16, a shoot made wins outright; a safe 5 leaves them to finish first.
  assert.equal(bestChoice(brain, choices, [0, 18, 16], me)?.bid?.shoot, true, "far behind: the Hail Mary shoot");
  // At 16, a made 5 wins the game: no need to risk 21 on a shoot.
  assert.equal(bestChoice(brain, choices, [16, 3, 2], me)?.bid?.tricks, 5, "ahead: the safe 5 that wins");
});

test("each round waits for the one before, and its jobs carry what the earlier rounds learned", async () => {
  type T = { readonly games: number };
  const results = new Map<number, T>();
  const jobs: Job[] = [];
  let finished = false;
  const kind: Tallies<T> = {
    mode: "moontune",
    none: { games: 0 },
    add: (a, b) => ({ games: a.games + b.games }),
    group: (id) => Math.floor(id / 2),
    brainFor: (id) => (id < 2 ? undefined : `after round ${Math.floor(id / 2)}`),
  };
  const threads: StudyThread<T>[] = Array.from({ length: 3 }, () => {
    let reply: (d: Done<T>) => void = () => undefined;
    return {
      post: (job) => {
        jobs.push(job);
        queueMicrotask(() => reply({ id: job.id, from: job.from, tally: { games: job.to - job.from } }));
      },
      listen: (done) => (reply = done),
      stop: () => undefined,
    };
  });
  const runner = new Runner(
    kind,
    results,
    () => [0, 1, 2, 3, 4, 5],
    25,
    () => (finished = !runner.running),
  );
  runner.start(threads);
  while (!finished) await new Promise((r) => setImmediate(r));
  const order = jobs.map((j) => j.id);
  for (const [later, earlier] of [
    [2, 1],
    [4, 3],
  ] as const)
    assert.ok(order.indexOf(later) > order.indexOf(earlier), `job ${later} after ${earlier}: ${order.join(" ")}`);
  assert.equal(jobs.find((j) => j.id === 0)?.brain, undefined);
  assert.equal(jobs.find((j) => j.id === 5)?.brain, "after round 2");
});

test("games add up, round 2 learns from round 1, and the results file reads back", () => {
  const first = playTune(0, 0, 2);
  assert.equal(first.games, 2);
  assert.ok(first.hands > 0 && first.worth.some((n) => n > 0));
  const results = new Map([[0, first]]);
  assert.equal(brainBefore(results, 0), undefined);
  const brain = brainFrom(brainBefore(results, 1));
  assert.ok(brain !== null && brain.worth.reduce((a, b) => a + b, 0) > 0);
  const second = playTune(SLOTS, 0, 1, brainBefore(results, 1));
  const both = new Map([
    [0, first],
    [SLOTS, second],
  ]);
  assert.deepEqual(fromTuneCsv(tuneCsv(both)), both);
  assert.deepEqual(addTune(NO_TUNE, first), first);
  assert.match(tuneSummary(both), /^Round 1 \(today's bot\): 2 games, .* Round 2: 1 games/);
});
