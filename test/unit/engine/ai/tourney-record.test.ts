// The bot tournament's full record (John, 2026-12-20): every hand of a mini game as one short line, each tile and each
// play one character, every bid and play with its reason; a line played back through the engine makes every move
// legally and ends with the result it records, in each game.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { GameId } from "../../../../src/engine/games.ts";
import type { Job, Result } from "../../../../src/engine/ai/tournament.ts";
import { playMiniGame } from "../../../../src/engine/ai/tournament.ts";
import {
  ALPHABET,
  charTile,
  parseHand,
  replayHand,
  replayedResult,
  tileChar,
} from "../../../../src/engine/ai/tourney-record.ts";

function played(job: Job): Result {
  const game = playMiniGame(job);
  for (;;) {
    const step = game.next();
    if (step.done === true) return step.value;
  }
}

test("every tile of the double-seven set is one character, and back", () => {
  const chars = new Set<string>();
  for (let hi = 0; hi <= 7; hi++)
    for (let lo = 0; lo <= hi; lo++) {
      const t = `${hi}${lo}` as Parameters<typeof tileChar>[0];
      chars.add(tileChar(t));
      assert.equal(charTile(tileChar(t)), t);
    }
  assert.equal(chars.size, 36);
  assert.equal(tileChar("77"), "z");
  assert.equal(ALPHABET.length, 62);
});

const jobs: readonly Job[] = [
  { game: "tn51", i: 7000, who: [0, 20] },
  { game: "tn51", i: 7001, who: [30, 12] },
  { game: "moon", i: 7000, who: [0, 5, 12] },
  { game: "moon", i: 7002, who: [33, 28, 15] },
  { game: "t42", i: 7000, who: [25, 9] },
];

for (const job of jobs)
  test(`${job.game} #${job.i}: every hand's line replays through the engine to the result it records`, () => {
    const result = played(job);
    assert.equal(result.record.length, result.hands.length, "a line for every hand counted");
    for (const line of result.record) {
      assert.ok(parseHand(job.game as GameId, line) !== null, line);
      const replay = replayHand(job.game, line);
      assert.ok("state" in replay, `${line}: ${"error" in replay ? replay.error : ""}`);
      if ("state" in replay) assert.equal(`|${replayedResult(replay.state)}`, line.slice(line.indexOf("|")), line);
    }
  });

test("a line that doesn't fit the deal is refused, not replayed", () => {
  const { record } = played({ game: "tn51", i: 7000, who: [0, 20] });
  const line = record[0] ?? "";
  assert.ok("error" in replayHand("tn51", line.replace(/ d\d /, " d9 ")));
  assert.equal(parseHand("tn51", "nonsense"), null);
});
