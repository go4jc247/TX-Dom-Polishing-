// Why a bot moved as it did (R-086): every bot move in every game, played through a hand, comes with a reason in
// words and the steps behind it; nothing is noted outside `explained`; and the words for tiles, bids and contracts.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import {
  bidWord,
  contractWord,
  explained,
  note,
  noting,
  percent,
  quietly,
  short,
  tileWord,
} from "../../../../src/engine/ai/why.ts";
import type { GameId } from "../../../../src/engine/games.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import { playMove, startMatch, viewOf } from "../../../../src/host/match.ts";

test("nothing imagined quietly is noted", () => {
  const { why } = explained(() => {
    note("made");
    quietly(() => note("imagined"));
  });
  assert.equal(why.basic, "made");
});

test("notes are kept only while a move is explained, and nested explains keep their own", () => {
  note("ignored");
  assert.equal(noting(), false);
  const outer = explained(() => {
    note("first", { a: 1 });
    const inner = explained(() => note("inner"));
    assert.equal(inner.why.basic, "inner");
    note("second");
    return 7;
  });
  assert.equal(outer.result, 7);
  assert.equal(outer.why.basic, "first · second");
  assert.deepEqual(outer.why.advanced[0], { basic: "first", detail: { a: 1 } });
  assert.equal(noting(), false);
});

test("tiles, bids, contracts and chances in players' words", () => {
  assert.equal(tileWord("64"), "6-4");
  assert.equal(bidWord({ points: 32, marks: 1, nello: false }), "32");
  assert.equal(bidWord({ points: 42, marks: 2, nello: false }), "2x");
  assert.equal(bidWord({ points: 42, marks: 1, nello: true }), "Low");
  assert.equal(contractWord({ kind: "pip", pip: 4 }), "4s");
  assert.equal(contractWord({ kind: "noTrump" }), "no trump");
  assert.equal(percent(0.456), "46%");
  assert.equal(short(0.12345), 0.123);
});

/** Every bot move of the first hand of `game`, the bots playing every seat: each one's reason. */
function firstHandReasons(game: GameId): string[] {
  let match = startMatch({ game, options: DEFAULT_OPTIONS, seed: [3, 5, 7, 9], firstEvent: 0 }).match;
  const reasons: string[] = [];
  while (match.game.phase !== "handOver" && match.game.phase !== "gameOver") {
    const seat = match.game.turn;
    const { result, why } = explained(() => chooseAction(viewOf(match, seat)));
    reasons.push(why.basic);
    const step = playMove(match, seat, result, { by: "bot", why });
    if ("ok" in step) throw new Error(step.message);
    match = step.match;
  }
  return reasons;
}

for (const game of ["t42", "tn51", "moon"] as const) {
  test(`${game}: every bot move of a hand has a reason in words`, () => {
    const reasons = firstHandReasons(game);
    assert.ok(reasons.length > 4, `${reasons.length} moves`);
    assert.deepEqual(
      reasons.filter((r) => r === ""),
      [],
      "a move with no reason",
    );
    // A move's reason is its own: none of the moves the bot imagines on the way (John wants each move's why).
    const long = reasons.filter((r) => r.split(" · ").length > 3);
    assert.deepEqual(long, [], "a reason that carries imagined moves");
  });
}
