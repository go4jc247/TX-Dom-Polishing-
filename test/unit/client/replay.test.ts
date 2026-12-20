// Watching a kept tournament hand face up (John, 2026-12-20): a hand's line played back into a frame per move, every
// hand face up, the trick and its winner, the bids, the contract and the score; and every kept hand summed up for the
// filters (character, outcome, contract, the characters' own touches), newest first.

import { test } from "node:test";
import assert from "node:assert/strict";
import { playMiniGame } from "../../../src/engine/ai/tournament.ts";
import type { Result } from "../../../src/engine/ai/tournament.ts";
import { keptGame } from "../../../src/client/ui/tourney-file.ts";
import { NO_FILTER, matches, replayOf, summaries, summaryLine } from "../../../src/client/ui/replay.ts";
import { seatSpot } from "../../../src/client/screens/replay-table.ts";

function played(game: "tn51" | "moon", i: number, who: number[]): Result {
  const g = playMiniGame({ game, i, who });
  for (;;) {
    const step = g.next();
    if (step.done === true) return step.value;
  }
}

test("a kept hand plays back into frames: the deal, every bid, the trump, every play with its trick and winner", () => {
  const kept = keptGame(played("tn51", 7000, [0, 20]), "15.135");
  const line = kept.lines[0] ?? "";
  const replay = replayOf("tn51", line, kept.who);
  assert.ok(replay !== null);
  const [deal] = replay.frames;
  assert.equal(deal?.step, "Deal");
  assert.equal(deal?.hands.flat().length, 36, "every domino face up at the deal");
  assert.ok(
    deal?.bids.every((b) => b === ""),
    "nobody has bid at the deal",
  );
  assert.deepEqual(
    replay.seats.map((s) => s.name),
    ["Pip", "Walt", "Pip", "Walt", "Pip", "Walt"],
  );
  assert.ok(
    replay.frames.some((f) => f.step === "Bidding" && f.said.includes("[")),
    "bids say why",
  );
  assert.ok(replay.frames.some((f) => f.step === "Trump" && f.contract !== null));
  const won = replay.frames.find((f) => f.winner !== null);
  assert.ok(won !== undefined && won.trick.length === 6, "a finished trick shows all six dominoes and its winner");
  const last = replay.frames.at(-1);
  const left = last?.hands.flat().length ?? 0;
  const tricksPlayed = replay.frames.filter((f) => f.winner !== null).length;
  assert.ok(left <= 36 - tricksPlayed * 6, "played dominoes leave the hands");
});

test("a Texas Moon hand shows each player's tricks and the widow once it is turned up", () => {
  const kept = keptGame(played("moon", 7000, [0, 5, 12]), "15.135");
  const replay = replayOf("moon", kept.lines[0] ?? "", kept.who);
  assert.ok(replay !== null);
  assert.equal(replay.frames[0]?.score.length, 3);
  assert.ok(replay.frames.some((f) => f.widow !== null));
  assert.equal(replayOf("moon", "nonsense", []), null);
});

test("the filters find hands by character, outcome, contract and the characters' touches; newest first", () => {
  const kept = [keptGame(played("tn51", 7000, [0, 20]), "v"), keptGame(played("tn51", 7001, [30, 12]), "v")];
  const all = summaries("tn51", kept);
  assert.equal(
    all.length,
    kept.reduce((n, k) => n + k.lines.length, 0),
  );
  assert.equal(all[0]?.i, 7001, "newest first");
  assert.ok(all.every((h) => matches(h, NO_FILTER)));
  const pips = all.filter((h) => matches(h, { ...NO_FILTER, who: "Pip" }));
  assert.ok(pips.length > 0 && pips.every((h) => h.who.includes("Pip")));
  const made = all.filter((h) => matches(h, { ...NO_FILTER, outcome: "made" }));
  assert.ok(made.every((h) => h.made));
  assert.ok(all.filter((h) => matches(h, { ...NO_FILTER, touch: "slip" })).every((h) => h.slips > 0));
  const first = all[0];
  assert.ok(first !== undefined);
  assert.match(summaryLine(first), /^#7001 hand \d+ · .+ bid .+ · (made|set) \d+\u2011\d+/);
});

test("the seat chosen sits at the bottom, the others round the table", () => {
  const bottom = seatSpot(2, 2, 6);
  assert.ok(Math.abs(bottom.x - 0.5) < 1e-9 && bottom.y > 0.8);
  const top = seatSpot(5, 2, 6);
  assert.ok(Math.abs(top.x - 0.5) < 1e-9 && top.y < 0.2);
});
