// Doubles catch doubles (R-033): a Nello where the doubles are a suit of their own. The bots judge a hand by the
// Nello the table lets them play, pick the likelier one when the bidder picks, and play the doubles as a suit.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import type { HandJudge } from "../../../../src/engine/ai/bidding.ts";
import { chooseBid, chooseContract, nelloChance } from "../../../../src/engine/ai/bidding.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { nelloExposure } from "../../../../src/engine/ai/shape.ts";
import { T42_BIDDING } from "../../../../src/engine/ai/t42/weights.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import type { GameState } from "../../../../src/engine/t42/state.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { inPlay, playAll } from "../t42/fixtures.ts";

const JUDGE: HandJudge = { rules: T42, model: T42_BIDDING };
const REGULAR: Contract = { kind: "nello", doublesOwnSuit: false };
const DOUBLES: Contract = { kind: "nello", doublesOwnSuit: true };
const nelloBid = { points: 42, marks: 1, nello: true };

const botPlays = (state: GameState) => chooseAction(view(state, state.turn));

test("Nello exposure counts the doubles as a suit: the 0-0 is safe as their lowest, the 6-6 exposed as their top", () => {
  // Regular: the 0-0 is the top blank, under which six blanks can follow its lead.
  assert.equal(nelloExposure(T42, ["00"], REGULAR), 6);
  assert.equal(nelloExposure(T42, ["00"], DOUBLES), 0);
  // Leading the 6-6, six lower doubles can follow under it; and each of them led makes it take the trick.
  assert.equal(nelloExposure(T42, ["66"], DOUBLES), 12);
});

test("with Bidder picks a bot bids Nello on the likelier way, and names that one when it wins", () => {
  // The four lowest doubles: exposed as the tops of their pip suits, safe as the lowest doubles.
  const hand: readonly Tile[] = ["33", "22", "11", "00", "10", "20", "30"];
  assert.ok(nelloChance(JUDGE, hand, REGULAR) < 0.85);
  assert.ok(nelloChance(JUDGE, hand, DOUBLES) > 0.95);
  assert.equal(chooseBid(JUDGE, hand, [nelloBid], null, [REGULAR]), null);
  assert.deepEqual(chooseBid(JUDGE, hand, [nelloBid], null, [REGULAR, DOUBLES]), nelloBid);
  assert.deepEqual(chooseContract(JUDGE, hand, [REGULAR, DOUBLES], nelloBid), DOUBLES);
});

/** Seat 0 bids Nello with doubles their own suit; seat 2 sits out. */
function doublesNello(hands: PerSeat<readonly Tile[]>): GameState {
  return inPlay({ hands, bidder: 0, bid: nelloBid, contract: DOUBLES });
}

test("a Doubles catch doubles bidder never leads a tile no defender can take: the 1-0 when it holds every one", () => {
  // The doubles being their own suit, the 1-1 is no one; holding every other one, the 1-0 would take the trick.
  const state = doublesNello([
    ["10", "21", "31", "41", "51", "61", "20"],
    ["00", "11", "22", "30", "32", "33", "40"],
    ["42", "43", "44", "50", "52", "53", "54"],
    ["55", "60", "62", "63", "64", "65", "66"],
  ]);
  assert.deepEqual(botPlays(state), { type: "play", tile: "20" });
});

test("a Doubles catch doubles bidder that can't follow throws its most dangerous tile, not its highest", () => {
  const state = doublesNello([
    ["55", "64", "00", "20", "30", "21", "31"],
    ["62", "50", "66", "65", "61", "60", "63"],
    ["10", "11", "22", "32", "33", "40", "41"],
    ["52", "54", "53", "51", "44", "43", "42"],
  ]);
  // Seat 1 takes the twos with the 6-2 and leads a five, which the bidder can't follow: its 5-5 is a double. Only four
  // lower doubles can catch the 5-5, but seven leads (three sixes, four fours) catch the 6-4.
  const after = playAll(state, ["20", "62", "52", "50", "54"]).state;
  assert.deepEqual(botPlays(after), { type: "play", tile: "64" });
});
