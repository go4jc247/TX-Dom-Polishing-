// The bot analysis's option to play every trick (John, 2026-12-10): a hand made or set early is still played to its
// last trick, with no lay-downs, so it shows all it would have taken; the result is the same as without it.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { DEFAULT_OPTIONS, parseOptions } from "../../../../src/engine/t42/options.ts";
import type { GameState } from "../../../../src/engine/t42/state.ts";
import { legalActions } from "../../../../src/engine/t42/moves.ts";
import { inPlay, must } from "./fixtures.ts";

const HANDS: PerSeat<readonly Tile[]> = [
  ["66", "65", "64", "63", "62", "55", "54"],
  ["61", "60", "53", "52", "51", "50", "44"],
  ["43", "42", "41", "40", "33", "32", "31"],
  ["30", "22", "21", "20", "11", "10", "00"],
];
const SIXES = { kind: "pip", pip: 6 } as const;

/** Plays the first legal tile at every turn until the hand ends; the hand's end and the tricks it had. */
function playOut(start: GameState): { end: GameState; tricks: number } {
  let state = start;
  let tricks = 0;
  while (state.phase === "play") {
    const tile = legalActions(state, state.turn).find((a) => a.type === "play");
    assert.ok(tile !== undefined);
    const step = must(state, state.turn, tile);
    tricks += step.events.filter((e) => e.type === "trickWon").length;
    state = step.state;
  }
  return { end: state, tricks };
}

test("a bid made early ends the hand early, unless every trick is played", () => {
  const bid = { points: 30, marks: 1, nello: false };
  const usual = playOut(inPlay({ hands: HANDS, bidder: 0, bid, contract: SIXES }));
  assert.ok(usual.tricks < 7, "made before the last trick, so not played on");
  const every = playOut(inPlay({ hands: HANDS, bidder: 0, bid, contract: SIXES, options: { playEveryTrick: true } }));
  assert.equal(every.tricks, 7);
  assert.equal(every.end.points[0] + every.end.points[1], 42);
  assert.equal(every.end.result?.outcome, usual.end.result?.outcome);
});

test("with every trick played, nobody may lay down, and a client can't ask for it", () => {
  const state = inPlay({
    hands: HANDS,
    bidder: 0,
    bid: { points: 30, marks: 1, nello: false },
    contract: SIXES,
    options: { playEveryTrick: true },
  });
  assert.ok(!legalActions(state, 0).some((a) => a.type === "layDown"));
  assert.equal(DEFAULT_OPTIONS.playEveryTrick, undefined);
  const parsed = parseOptions({ playEveryTrick: true });
  assert.ok(typeof parsed !== "string" && parsed.playEveryTrick === undefined);
});
