// The Tennessee 51 bidder's lead read from the table (ai/lead-read.ts) and its team-mates' double signal (ai/play.ts),
// on hand 2285 of John's off check: threes, bid by seat 0 with the 3-3, 6-3 and 5-3 and the offs 7-2, 6-0 and 2-1.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { isTrump } from "../../../../src/engine/core/contract.ts";
import { explained } from "../../../../src/engine/ai/why.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import { playMove, startMatch, viewOf } from "../../../../src/host/match.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { STOP_RISK, readLead } from "../../../../src/engine/ai/lead-read.ts";
import type { PerSeat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import type { GameState } from "../../../../src/engine/t42/state.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { TN51 } from "../../../../src/engine/tn51/ruleset.ts";
import { inPlay, must } from "../t42/fixtures.ts";

const THREES: Contract = { kind: "pip", pip: 3 };

const DEAL: PerSeat<Tile[]> = [
  ["72", "60", "21", "53", "33", "63"],
  ["62", "00", "65", "51", "31", "40"],
  ["10", "41", "44", "11", "73", "30"],
  ["66", "70", "64", "50", "32", "20"],
  ["77", "76", "74", "54", "61", "42"],
  ["75", "52", "55", "22", "43", "71"],
];

function start(): GameState {
  return inPlay({
    hands: DEAL,
    bidder: 0,
    bid: { points: 34, marks: 1, nello: false },
    contract: THREES,
    rules: TN51,
  });
}

/** Every seat plays as the bots do until it is seat 0's lead with `tricks` tricks played. */
function botsUntil(tricks: number): GameState {
  let state = start();
  while (state.tricks.length < tricks || state.turn !== 0 || state.trick.length !== 0) {
    const action = chooseAction(view(state, state.turn));
    if (action === null) break;
    state = must(state, state.turn, action).state;
  }
  return state;
}

test("a team-mate who can't follow the bidder's trump lead, with no count, signals as cheaply as it can", () => {
  // Seat 4 holds the 7-7, the 7-6, the 7-4, the 5-4, the 6-1 and the 4-2, and no trump. The 7-4 would show its 7-7,
  // but the tile it needs least is the 6-1, and it holds neither the 6-6 nor the 1-1: so the 6-1 says just that, and
  // keeps the 7-4 (John, 2026-12-14: of the honest signals, the one that hurts the hand least).
  const state = must(start(), 0, { type: "play", tile: "33" }).state;
  const seats = [1, 2, 3] as const;
  const tiles: Tile[] = ["31", "73", "32"];
  const played = seats.reduce((s, seat, i) => must(s, seat, { type: "play", tile: tiles[i] ?? "31" }).state, state);
  assert.deepEqual(chooseAction(view(played, 4)), { type: "play", tile: "61" });
});

test("John's read: the 7-3 on the first trump lead puts the last trump out, the 3-0, in a team-mate's hand", () => {
  // Seat 2 threw the 7-3 rather than the 3-0 it must hold, so the last trump is with a team-mate: the bidder keeps
  // both its trumps to get back in and leads an off, the 6-0; the old play pulled with the 6-3. (Seat 4 now signals
  // with its cheapest tile, the 6-1, and keeps the 7-4 that once showed its 7-7, so the bidder no longer leads the 7-2
  // for it to take: John, 2026-12-14.)
  const state = botsUntil(1);
  assert.deepEqual(
    state.tricks[0]?.plays.map((p) => p.tile),
    ["33", "31", "73", "32", "61", "43"],
  );
  assert.equal(readLead(view(state, 0)), "60");
});

test("the bidder stops pulling only when an opponent holding a trump is unlikely", () => {
  assert.ok(STOP_RISK > 0.5 && STOP_RISK < 1);
  // At the first lead every trump is out and the plays tell nothing: the old play's pull stands.
  assert.equal(readLead(view(start(), 0)), null);
});

test("holding its last trump, the bidder gives up the lead with an off only when it can afford to lose that trick (John)", () => {
  // A dealt Tennessee 51 hand (seed 10031) where leading the off would have cost the bid: the bidder keeps the lead.
  let match = startMatch({ game: "tn51", options: DEFAULT_OPTIONS, seed: [10031, 41, 6, 8], firstEvent: 0 }).match;
  let kept: boolean | null = null;
  while (match.game.phase === "bidding" || match.game.phase === "contract" || match.game.phase === "play") {
    const g = match.game as GameState;
    const seat = g.turn;
    const { result, why } = explained(() => chooseAction(viewOf(match, seat) as never));
    if (why.basic.includes("Kept the lead"))
      kept = result?.type === "play" && g.contract !== null && isTrump(result.tile, g.contract);
    const step = playMove(match, seat, result);
    if ("ok" in step) assert.fail(step.message);
    match = step.match;
  }
  assert.equal(kept, true, "the bidder kept the lead with its trump");
});

test("in Texas 42 too, the bidder on its last trump keeps the lead when it can't afford to lose an off's trick (John)", () => {
  // A dealt Texas 42 hand (seed 1069) where the search would have led an off with its last trump in hand.
  let match = startMatch({ game: "t42", options: DEFAULT_OPTIONS, seed: [1069, 41, 6, 8], firstEvent: 0 }).match;
  let kept: boolean | null = null;
  while (match.game.phase === "bidding" || match.game.phase === "contract" || match.game.phase === "play") {
    const g = match.game as GameState;
    const seat = g.turn;
    const { result, why } = explained(() => chooseAction(viewOf(match, seat) as never));
    const steps = why.advanced.map((s) => s.basic).join(" ");
    if (steps.includes("Kept the lead"))
      kept = result?.type === "play" && g.contract !== null && isTrump(result.tile, g.contract);
    const step = playMove(match, seat, result);
    if ("ok" in step) assert.fail(step.message);
    match = step.match;
  }
  assert.equal(kept, true, "the bidder kept the lead with its trump");
});
