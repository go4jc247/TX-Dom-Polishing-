// Tennessee 51 bots: whole games of six bots, every move legal and the same for the same view; bot teams against random
// players and against the stand-in that played before the bots were fitted; and small positions: bidding by the fitted
// weights, feeding count to a team-mate, and which opponent a Nello bidder sits out.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat, Seat, Team } from "../../../../src/engine/seats.ts";
import { seatsOf } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import type { HandJudge } from "../../../../src/engine/ai/bidding.ts";
import { chooseBid, chooseContract, plainContracts } from "../../../../src/engine/ai/bidding.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { movesBy } from "../../../../src/engine/ai/player.ts";
import { chooseOpponentOut } from "../../../../src/engine/ai/sit-out.ts";
import { TN51_BIDDING } from "../../../../src/engine/ai/tn51/weights.ts";
import { newGame } from "../../../../src/engine/t42/game.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import type { BidEntry, GameState } from "../../../../src/engine/t42/state.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { TN51 } from "../../../../src/engine/tn51/ruleset.ts";
import type { Chooser } from "../t42/fixtures.ts";
import { inPlay, playAll, playGame, randomPlayer, testSeed } from "../t42/fixtures.ts";
import { games } from "../../scale.ts";
import { STAND_IN } from "./stand-in.ts";

const SHORT_GAME = { ...DEFAULT_OPTIONS, marksToWin: 3 };

/** The bot, checked at every move: it picks one of the view's legal moves, and the same view gets the same move. */
const checkedBot: Chooser = (seatView) => {
  const action = chooseAction(seatView);
  assert.ok(
    seatView.legal.some((move) => JSON.stringify(move) === JSON.stringify(action)),
    "the move is one of the legal ones",
  );
  assert.deepEqual(chooseAction(seatView), action, "the same view gets the same move");
  return action;
};

const sixBots: PerSeat<Chooser> = seatsOf(TN51.seatRing).map(() => checkedBot);

test("six bots play whole Tennessee 51 games, every move legal and repeatable, and the same seed plays the same game", () => {
  for (let seed = 1; seed <= games(3, 10); seed++) {
    const game = playGame(TN51, seed, sixBots, SHORT_GAME);
    assert.notEqual(game.state.winner, null);
    if (seed <= games(1, 2)) assert.deepEqual(playGame(TN51, seed, sixBots, SHORT_GAME).events, game.events);
  }
});

test("Tennessee 51 bots bid, name pip and no-trump contracts, make most and are set in some", () => {
  const outcomes = new Map<string, number>();
  const bots = seatsOf(TN51.seatRing).map(() => chooseAction);
  for (let seed = 1; seed <= games(6, 12); seed++) {
    for (const e of playGame(TN51, seed, bots, SHORT_GAME).events) {
      if (e.type !== "handEnded") continue;
      for (const key of [e.result.outcome, e.result.contract.kind]) outcomes.set(key, (outcomes.get(key) ?? 0) + 1);
    }
  }
  const made = outcomes.get("made") ?? 0;
  const set = outcomes.get("set") ?? 0;
  assert.ok(set > 0 && made > 2 * set, `made ${made}, set ${set}`);
  for (const kind of ["pip", "noTrump"]) assert.ok(outcomes.has(kind), `bots should name ${kind}`);
});

/** How many of `games` seeded games to 3 marks a team of bots wins against `rival`, taking each team in turn. */
function botWins(games: number, rival: (seed: number) => Chooser): number {
  let wins = 0;
  for (let seed = 1; seed <= games; seed++) {
    const botTeam: Team = seed % 2 === 0 ? 0 : 1;
    const other = rival(seed);
    const players = seatsOf(TN51.seatRing).map((s) => (s % 2 === botTeam ? chooseAction : other));
    if (playGame(TN51, seed, players, SHORT_GAME).state.winner === botTeam) wins++;
  }
  return wins;
}

// Measured over 500 seeded games to 7 marks each, the bots taking each team in turn: they won 498 against random
// players and all 500 against the stand-in. The tests play fewer, shorter games and ask for nine in ten.
const WIN_RATE_GAMES = games(20, 40);

test("a team of Tennessee 51 bots beats a team of random players", () => {
  const wins = botWins(WIN_RATE_GAMES, randomPlayer);
  assert.ok(wins >= WIN_RATE_GAMES * 0.9, `bots won ${wins} of ${WIN_RATE_GAMES}`);
});

test("a team of Tennessee 51 bots beats the stand-in that played before them", () => {
  const standIn: Chooser = (seatView) => movesBy(STAND_IN, seatView);
  const wins = botWins(WIN_RATE_GAMES, () => standIn);
  assert.ok(wins >= WIN_RATE_GAMES * 0.9, `bots won ${wins} of ${WIN_RATE_GAMES}`);
});

const JUDGE: HandJudge = { rules: TN51, model: TN51_BIDDING };
const OPENING_BIDS = [34, 35, 36, 37, 38, 39, 40].map((points) => ({ points, marks: 1, nello: false }));

test("a Tennessee 51 hand of top sevens bids and names sevens; a hand of nothing passes", () => {
  const sevens: readonly Tile[] = ["77", "76", "75", "74", "73", "66"];
  const bid = chooseBid(JUDGE, sevens, OPENING_BIDS, null, []);
  if (bid === null) throw new assert.AssertionError({ message: "the strong hand should bid" });
  assert.deepEqual(chooseContract(JUDGE, sevens, plainContracts(TN51), bid), { kind: "pip", pip: 7 });
  assert.equal(chooseBid(JUDGE, ["52", "41", "31", "30", "20", "10"], OPENING_BIDS, null, []), null);
});

// Seat 0 bids sevens. Teams: 0, 2 and 4 against 1, 3 and 5.
const DEAL: PerSeat<readonly Tile[]> = [
  ["77", "76", "75", "74", "72", "71"],
  ["73", "70", "66", "65", "63", "62"],
  ["61", "60", "55", "54", "53", "52"],
  ["51", "50", "44", "43", "42", "41"],
  ["64", "40", "33", "31", "30", "22"],
  ["32", "21", "20", "11", "10", "00"],
];
const SEVENS: Contract = { kind: "pip", pip: 7 };

test("a Tennessee 51 bot gives count to a team-mate's trick nobody still to play can take", () => {
  const start = inPlay({
    hands: DEAL,
    bidder: 0,
    bid: { points: 34, marks: 1, nello: false },
    contract: SEVENS,
    rules: TN51,
  });
  // The 7-7 can't be beaten, so seat 4 feeds it the 6-4, worth 10.
  const state = playAll(start, ["77", "70", "61", "51"]).state;
  assert.deepEqual(chooseAction(view(state, 4)), { type: "play", tile: "64" });
});

/** Seat 0 has won the auction with `bids` and now names its contract. */
function afterAuction(bids: readonly BidEntry[]): GameState {
  const high = bids.findLast((e) => e.bid !== null) ?? null;
  return { ...newGame(TN51, DEFAULT_OPTIONS, testSeed(5)).state, phase: "contract", bids, high, turn: 0 };
}

const passed = (seat: Seat): BidEntry => ({ seat, bid: null });
const bidBy = (seat: Seat, points: number): BidEntry => ({ seat, bid: { points, marks: 1, nello: false } });
const nelloBy0: BidEntry = { seat: 0, bid: { points: 51, marks: 1, nello: true } };

// Seat 3 deals, so seats 4 and 5 bid before the bidder and 1, 2 and 3 after it: seat 5 passed with nothing to beat,
// seats 1 and 3 passed only over the Nello.
const LATE_NELLO = [passed(4), passed(5), nelloBy0, passed(1), passed(2), passed(3)];

test("a Nello bidder sits out the opponent whose bidding showed least", () => {
  const sitOut = (bids: readonly BidEntry[]): Seat => chooseOpponentOut(view(afterAuction(bids), 0), [1, 3, 5]);
  assert.equal(sitOut(LATE_NELLO), 5);
  // Seat 0 deals: seat 1 bid only 34; seat 3 bid 40, and seat 5 passed over it.
  assert.equal(sitOut([bidBy(1, 34), passed(2), bidBy(3, 40), passed(4), passed(5), nelloBy0]), 1);
  // Seat 2 deals: seat 3 passed with nothing to beat, seat 5 bid 36, seat 1 passed over the Nello.
  assert.equal(sitOut([passed(3), bidBy(4, 35), bidBy(5, 36), nelloBy0, passed(1), passed(2)]), 3);
  // Nothing tells them apart: the first opponent to the bidder's left.
  assert.equal(sitOut([passed(1), passed(2), passed(3), passed(4), passed(5), nelloBy0]), 1);
});

test("a bot that declared Nello names it with the opponent it sits out", () => {
  const action = chooseAction(view(afterAuction(LATE_NELLO), 0));
  assert.deepEqual(action, { type: "contract", contract: { kind: "nello", doublesOwnSuit: false }, opponentOut: 5 });
});
