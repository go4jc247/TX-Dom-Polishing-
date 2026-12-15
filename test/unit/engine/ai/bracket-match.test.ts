// A tournament match the bots play out (R-103): a whole game to the tournament's marks, or to 21 in Texas Moon, the
// same every time from its seed.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { MatchJob, MatchResult } from "../../../../src/engine/ai/bracket-match.ts";
import { playMatch } from "../../../../src/engine/ai/bracket-match.ts";

function play(job: MatchJob): MatchResult {
  const game = playMatch(job);
  for (let step = game.next(); ; step = game.next()) if (step.done === true) return step.value;
}

test("a Texas Moon match is played to 21: the winner has the top score, and each seat's bids made are counted", () => {
  const job: MatchJob = { game: "moon", id: "m", seed: 5, seats: [0, 1, 2], target: 7 };
  const r = play(job);
  assert.equal(r.kind, "moon");
  if (r.kind !== "moon") return;
  assert.ok((r.scores[r.winner] ?? 0) >= 21);
  assert.equal(Math.max(...r.scores), r.scores[r.winner]);
  assert.equal(r.bidsMade.length, 3);
  assert.deepEqual(play(job), r, "the seed fixes the match");
});

test("a Texas 42 match is played to the tournament's marks", () => {
  const r = play({ game: "t42", id: "p", seed: 9, seats: [0, 1, 2, 3], target: 3 });
  assert.equal(r.kind, "pair");
  if (r.kind !== "pair") return;
  assert.equal(r.marks[r.winner], 3);
  assert.ok((r.marks[1 - r.winner] ?? 0) < 3);
});
