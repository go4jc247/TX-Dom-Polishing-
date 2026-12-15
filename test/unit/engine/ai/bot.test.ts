// Bots: whole games where every move a bot makes is accepted and the game ends, games against random players the
// bots should win, and small positions where the right play is clear.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import { atSeat, teamOf } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { isTrump } from "../../../../src/engine/core/contract.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { DOUBLE_SIX_PIPS } from "../../../../src/engine/tiles.ts";
import type { HandJudge } from "../../../../src/engine/ai/bidding.ts";
import { chooseBid, chooseContract } from "../../../../src/engine/ai/bidding.ts";
import { T42_BIDDING } from "../../../../src/engine/ai/t42/weights.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { know } from "../../../../src/engine/ai/knowledge.ts";
import { trumpPlay } from "../../../../src/engine/ai/play.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import type { Action, GameState } from "../../../../src/engine/t42/state.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import type { Chooser } from "../t42/fixtures.ts";
import { inPlay, playAll, playGame, randomPlayer } from "../t42/fixtures.ts";
import { games } from "../../scale.ts";

const bots: PerSeat<Chooser> = [chooseAction, chooseAction, chooseAction, chooseAction];

test("four bots play whole games, every move legal, and the same seed plays the same game", () => {
  for (let seed = 1; seed <= games(3, 30); seed++) {
    const game = playGame(T42, seed, bots);
    assert.notEqual(game.state.winner, null);
    if (seed <= games(1, 3)) assert.deepEqual(playGame(T42, seed, bots).events, game.events);
  }
});

test("bots bid, name contracts and make some of them", () => {
  const outcomes = new Set<string>();
  for (let seed = 1; seed <= games(4, 20); seed++) {
    for (const e of playGame(T42, seed, bots).events) if (e.type === "handEnded") outcomes.add(e.result.outcome);
  }
  assert.ok(outcomes.has("made"), "bots should make bids");
  assert.ok(outcomes.has("set"), "bots should sometimes be set");
});

test("a bot team beats a random team", () => {
  let wins = 0;
  const played = 40;
  for (let seed = 1; seed <= played; seed++) {
    const random = randomPlayer(seed);
    const game = playGame(T42, seed, [chooseAction, random, chooseAction, random]);
    if (game.state.winner === teamOf(0)) wins++;
  }
  assert.ok(wins >= played * 0.85, `bots won ${wins} of ${played}`);
});

const JUDGE: HandJudge = { rules: T42, model: T42_BIDDING };
/** The Nello a table without Bidder picks plays. */
const REGULAR_NELLO: Contract[] = [{ kind: "nello", doublesOwnSuit: false }];
const OPENING_BIDS = [30, 31, 32, 33, 34, 35, 36].map((points) => ({ points, marks: 1, nello: false }));
const SIX_TRUMPS: readonly Tile[] = ["66", "65", "64", "63", "62", "55", "44"];
const NOTHING: readonly Tile[] = ["52", "51", "43", "41", "31", "20", "10"];

test("a hand full of top trumps bids and names them; a weak hand passes", () => {
  const bid = chooseBid(JUDGE, SIX_TRUMPS, OPENING_BIDS, null, REGULAR_NELLO);
  if (bid === null) throw new Error("the strong hand should bid");
  const contracts: Contract[] = [
    ...DOUBLE_SIX_PIPS.map((pip): Contract => ({ kind: "pip", pip })),
    { kind: "noTrump" },
  ];
  assert.deepEqual(chooseContract(JUDGE, SIX_TRUMPS, contracts, bid), SIXES);
  assert.equal(chooseBid(JUDGE, NOTHING, OPENING_BIDS, null, REGULAR_NELLO), null);
});

test("a hand that can lay down bids marks, and a hand with nothing to fear bids Nello", () => {
  const top = [42, 84].map((points) => ({ points: 42, marks: points / 42, nello: false }));
  const allSixes: readonly Tile[] = ["66", "65", "64", "63", "62", "61", "60"];
  assert.deepEqual(chooseBid(JUDGE, allSixes, top, null, REGULAR_NELLO), { points: 42, marks: 2, nello: false });
  const nello = { points: 42, marks: 1, nello: true };
  assert.deepEqual(chooseBid(JUDGE, atSeat(NELLO_DEAL, 0), [...OPENING_BIDS, nello], null, REGULAR_NELLO), nello);
});

test("a Nello at any level needs the certainty of a 42 bid, and a sure one is bid at 42", () => {
  const nellos = [...OPENING_BIDS.map((b) => ({ ...b, nello: true })), { points: 42, marks: 1, nello: true }];
  // About a 3 in 4 chance of Nello: enough for a points bid, not for a hand lost on one trick.
  const fair: readonly Tile[] = ["61", "60", "32", "31", "30", "20", "00"];
  assert.equal(chooseBid(JUDGE, fair, [...OPENING_BIDS, ...nellos], null, REGULAR_NELLO)?.nello ?? false, false);
  const sure = chooseBid(JUDGE, atSeat(NELLO_DEAL, 0), [...OPENING_BIDS, ...nellos], null, REGULAR_NELLO);
  assert.deepEqual(sure, { points: 42, marks: 1, nello: true });
});

test("a bot takes its partner's bid only with points to spare", () => {
  // On its own this hand bids 38.
  const hand: readonly Tile[] = ["66", "65", "64", "63", "61", "55", "20"];
  const over = (points: number) => {
    const choices = OPENING_BIDS.concat([37, 38, 39, 40, 41, 42].map((p) => ({ points: p, marks: 1, nello: false })));
    return chooseBid(
      JUDGE,
      hand,
      choices.filter((b) => b.points > points),
      { points, marks: 1, nello: false },
      REGULAR_NELLO,
    );
  };
  assert.equal(over(35), null);
  assert.equal(over(34)?.points, 38);
});

// A full deal for play positions. Seat 0 bids, sixes trump unless a test says otherwise.
const DEAL: PerSeat<readonly Tile[]> = [
  ["66", "65", "64", "63", "55", "54", "51"],
  ["62", "61", "44", "43", "42", "41", "40"],
  ["60", "50", "53", "52", "33", "32", "31"],
  ["30", "22", "21", "20", "11", "10", "00"],
];
const SIXES: Contract = { kind: "pip", pip: 6 };
const bid30 = { points: 30, marks: 1, nello: false };

function botPlays(state: GameState, seat: Seat = state.turn): Action | null {
  return chooseAction(view(state, seat));
}

test("the bidder holding the top trumps leads them", () => {
  const state = inPlay({ hands: DEAL, bidder: 0, bid: bid30, contract: SIXES });
  const action = botPlays(state);
  assert.equal(action?.type, "play");
  if (action?.type === "play") assert.ok(isTrump(action.tile, SIXES), `led ${action.tile}`);
});

test("a bot gives count to its partner once nobody left to play can take the trick", () => {
  const start = inPlay({ hands: DEAL, bidder: 0, bid: bid30, contract: SIXES });
  // Trick 1 pulls trumps and shows seat 3 has none; then seat 0 leads the 5-5, which only a trump could beat.
  const state = playAll(start, ["66", "62", "60", "00", "55", "44"]).state;
  assert.deepEqual(botPlays(state), { type: "play", tile: "50" });
});

// The old play's rule, which breaks the search's ties. Here the search, solving all its deals (R-059), overrules it:
// over 2,000 fair deals giving the 5-0 makes the bid in 24% of them, the 5-3 or 5-2 in 18-19%.
test("the old play keeps its count while the last seat to play might still trump its partner's trick", () => {
  const start = inPlay({ hands: DEAL, bidder: 0, bid: bid30, contract: SIXES });
  const seatView = view(playAll(start, ["55", "44"]).state, 2);
  const legal = seatView.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  assert.notEqual(trumpPlay.choose(know(seatView), legal), "50");
});

test("the bidder calls for the trump double only when it doesn't hold it", () => {
  const without: PerSeat<readonly Tile[]> = [
    ["65", "64", "63", "55", "54", "51", "50"],
    ["66", "62", "44", "43", "42", "41", "40"],
    ["61", "60", "53", "52", "33", "32", "31"],
    ["30", "22", "21", "20", "11", "10", "00"],
  ];
  const lacking = playAll(inPlay({ hands: without, bidder: 0, bid: bid30, contract: SIXES }), ["65"]).state;
  assert.deepEqual(botPlays(lacking, 0), { type: "callDouble", call: true });
  const holding = playAll(inPlay({ hands: DEAL, bidder: 0, bid: bid30, contract: SIXES }), ["65"]).state;
  assert.deepEqual(botPlays(holding, 0), { type: "callDouble", call: false });
});

test("a bot lays down when its claim is certain", () => {
  const sure: PerSeat<readonly Tile[]> = [
    ["66", "65", "64", "63", "62", "61", "60"],
    ["55", "54", "53", "52", "51", "50", "44"],
    ["43", "42", "41", "40", "33", "32", "31"],
    ["30", "22", "21", "20", "11", "10", "00"],
  ];
  const state = inPlay({ hands: sure, bidder: 0, bid: bid30, contract: SIXES });
  const keys: Tile[] = ["66", "65", "64", "63", "62", "61", "60"];
  assert.deepEqual(botPlays(state), { type: "layDown", claim: { kind: "sweep", keys, trumpsOut: 0 } });
});

// Nello: seat 0 bids with low tiles; seat 2 sits out.
const NELLO_DEAL: PerSeat<readonly Tile[]> = [
  ["41", "40", "30", "20", "21", "10", "00"],
  ["66", "65", "64", "63", "62", "61", "60"],
  ["55", "54", "53", "52", "51", "50", "44"],
  ["43", "42", "33", "32", "31", "22", "11"],
];
const NELLO: Contract = { kind: "nello", doublesOwnSuit: false };
const nelloBid = { points: 42, marks: 1, nello: true };

test("a Nello bidder that can't follow throws its most dangerous tile", () => {
  const start = inPlay({ hands: NELLO_DEAL, bidder: 0, bid: nelloBid, contract: NELLO });
  // Seat 1 takes the 1s with the 6-1, then leads a six, which the bidder can't follow.
  const state = playAll(start, ["10", "61", "31", "63", "43"]).state;
  // Nothing the bidder has left can take a trick now, so it lays down (R-078, John 2026-12-09) ...
  assert.equal(botPlays(state)?.type, "layDown");
  // ... and without that choice, it throws its most dangerous tile
  const seen = view(state, state.turn);
  assert.deepEqual(chooseAction({ ...seen, legal: seen.legal.filter((a) => a.type !== "layDown") }), {
    type: "play",
    tile: "00",
  });
});

test("a Nello defender that can't follow sheds a high tile and keeps its low ones", () => {
  const start = inPlay({ hands: NELLO_DEAL, bidder: 0, bid: nelloBid, contract: NELLO });
  const state = playAll(start, ["10", "61", "31", "63"]).state;
  // Its highest tile is the 3-3, the top of the threes; the low 3-2 and 2-2 stay to play under the bidder later.
  assert.deepEqual(botPlays(state), { type: "play", tile: "33" });
});

test("a bot that can't win a trick throws its deadest tile first, so what it keeps tells true (John)", () => {
  // John's hand: fives trump, P4 bid 34. His partner P3 threw the 6-0 and the 4-0 and kept the useless 1-0, so John
  // took the 1-0 for the bidder's last off and threw the double six the bidder's 6-4 needed.
  const hands: PerSeat<readonly Tile[]> = [
    ["66", "61", "52", "51", "42", "20", "00"],
    ["65", "43", "41", "32", "30", "21", "11"],
    ["63", "62", "60", "54", "44", "40", "10"],
    ["64", "55", "53", "50", "33", "31", "22"],
  ];
  const fives: Contract = { kind: "pip", pip: 5 };
  const start = inPlay({ hands, bidder: 3, bid: { points: 34, marks: 1, nello: false }, contract: fives });
  const seatView = view(playAll(start, ["55", "51", "65", "54", "53", "52", "41"]).state, 2);
  const legal = seatView.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  assert.equal(trumpPlay.choose(know(seatView), legal), "10");
});
