// The bot tournament's mini games (R-099): played a move at a time, the same every time from the same number, with up
// to eight partnership hands (four deals, sides swapped) or six Texas Moon hands, and marks that add up.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Job, Result } from "../../../../src/engine/ai/tournament.ts";
import { MOON_DEALS, PAIR_DEALS, playMiniGame } from "../../../../src/engine/ai/tournament.ts";
import { CHARACTERS } from "../../../../src/engine/ai/characters.ts";

const at = (id: string): number => CHARACTERS.findIndex((c) => c.id === id);

/** Plays a mini game to the end; its result and how many moves it took. */
function played(job: Job): { result: Result; moves: number } {
  const game = playMiniGame(job);
  for (let moves = 0; ; moves++) {
    const step = game.next();
    if (step.done === true) return { result: step.value, moves };
    assert.ok(moves < 5000, "the mini game should end");
  }
}

test("a Tennessee 51 mini game: two characters, sides swapped on each deal, marks for every hand, the same every time", () => {
  const job: Job = { game: "tn51", i: 7, who: [at("hank-jr"), at("tilly-mae")] };
  const { result, moves } = played(job);
  assert.equal(result.kind, "pair");
  if (result.kind !== "pair") return;
  assert.ok(moves > 20);
  assert.ok(result.hands.length > 0 && result.hands.length <= PAIR_DEALS * 2);
  assert.equal(result.marks[0] + result.marks[1], result.hands.length);
  for (const h of result.hands) assert.equal(h.pts[0] + h.pts[1] <= 51, true);
  assert.deepEqual(played(job).result, result, "the same number plays the same mini game");
});

test("a Texas Moon mini game: three characters, every one in every seat, each hand scored", () => {
  const job: Job = { game: "moon", i: 3, who: [at("bo"), at("rusty"), at("gigi")] };
  const { result } = played(job);
  assert.equal(result.kind, "moon");
  if (result.kind !== "moon") return;
  assert.ok(result.hands.length > 0 && result.hands.length <= MOON_DEALS * 3);
  const sum = (n: number): number => result.hands.reduce((s, h) => s + (h.pts[n] ?? 0), 0);
  assert.deepEqual(result.scores, [sum(0), sum(1), sum(2)]);
});
