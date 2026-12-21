// The offense-against-defense test (John, 2026-12-20): every seat one of two characters (or one against itself), one
// side bidding as it would and the other never; each deal played again with the roles and cards swapped; a deal the
// offense passes out dealt again until it bids. Every hand is recorded and replays.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Job, Result } from "../../../../src/engine/ai/tournament.ts";
import { playMiniGame } from "../../../../src/engine/ai/tournament.ts";
import { parseHand, replayHand, replayedResult } from "../../../../src/engine/ai/tourney-record.ts";

function played(job: Job): Result {
  const g = playMiniGame(job);
  for (;;) {
    const step = g.next();
    if (step.done === true) return step.value;
  }
}

const BIDS = /([.s]|[0-9]{1,2}|[mn][0-9])([FBCD])/g;

for (const job of [
  { game: "tn51", i: 3, who: [0, 20], test: "offDef" },
  { game: "t42", i: 3, who: [33, 0], test: "offDef" },
  { game: "moon", i: 3, who: [12, 30], test: "offDef" },
] as const)
  test(`${job.game}: the defense never bids, the offense always does, the roles swap, every hand replays`, () => {
    const r = played({ ...job, who: [...job.who] });
    assert.equal(r.kind, "offDef");
    if (r.kind !== "offDef") return;
    assert.equal(r.hands.length, 8, "a full mini game: the offense is dealt to until it bids");
    assert.deepEqual(new Set(r.hands.map((h) => h.offense)), new Set([0, 1]), "each character on offense");
    r.record.forEach((line, n) => {
      const hand = parseHand(job.game, line);
      const h = r.hands[n];
      assert.ok(hand !== null && h !== undefined);
      const offLetter = h.offense === 0 ? "A" : "B";
      [...hand.bids.matchAll(BIDS)].forEach(([, token, reason], k) => {
        const seat = (hand.dealer + 1 + k) % hand.seats.length;
        if (hand.seats[seat] !== offLetter) assert.deepEqual([token, reason], [".", "D"], `${line}: seat ${seat}`);
        else assert.notEqual(reason, "D");
      });
      const replay = replayHand(job.game, line);
      assert.ok("state" in replay, line);
      if ("state" in replay) assert.equal(`|${replayedResult(replay.state)}`, line.slice(line.indexOf("|")));
    });
  });

test("a character against itself plays each deal once, every seat its own", () => {
  const r = played({ game: "tn51", i: 4, who: [7, 7], test: "offDef" });
  assert.ok(r.kind === "offDef" && r.hands.length === 8 && r.hands.every((h) => h.offense === 0));
  assert.ok(r.record.every((line) => line.startsWith("AAAAAA ")));
});

test("t42: a timid offense still gets all 8 hands (Pip against himself needs 62 deals on one; the limit was 60)", () => {
  const r = played({ game: "t42", i: 5, who: [0, 0], test: "offDef" });
  assert.equal(r.kind, "offDef");
  if (r.kind !== "offDef") return;
  assert.equal(r.hands.length, 8);
  assert.ok(Math.max(...r.hands.map((h) => h.passed)) > 60);
});
