// The set alert (John, 2026-12-14; R-096): in Texas Moon, the trick that sets the bidder is marked, good news for the
// others and bad for the bidder, the trick held on the table longer; the host's bots wait longer after it too.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Seat } from "../../../src/engine/seats.ts";
import type { Trick } from "../../../src/engine/core/trick.ts";
import type { Tile } from "../../../src/engine/tiles.ts";
import type { MoonState } from "../../../src/engine/moon/state.ts";
import { moonView } from "../../../src/engine/moon/view.ts";
import { setAlertOf, setWords } from "../../../src/client/ui/set-alert.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { justSet, PACING, pauseBefore } from "../../../src/host/pacing.ts";
import type { Match } from "../../../src/host/match.ts";
import { moonInPlay } from "../engine/moon/fixtures.ts";

const won = (winner: Seat, tiles: readonly string[]): Trick => ({
  plays: tiles.map((tile, i) => ({ seat: ((2 + i) % 3) as Seat, tile: tile as Tile })),
  winner,
  points: 1,
});

/** P3 bid 5 with ones trump; `winners` took the tricks played so far, each hand holding the rest of its 7. */
function afterTricks(winners: readonly Seat[]): MoonState {
  const plays = [
    ["11", "31", "41"],
    ["61", "53", "51"],
    ["21", "55", "52"],
    ["44", "64", "42"],
  ];
  const base = moonInPlay({
    hands: [
      ["65", "63", "43"],
      ["66", "22", "00"],
      ["62", "54", "33"],
    ],
    widow: "32",
    bidder: 2,
    bid: { tricks: 5, shoot: false },
    contract: { kind: "pip", pip: 1 },
  });
  const hands = base.hands.map((h) => [...h, "60", "50", "40", "30"].slice(0, 7 - winners.length)) as Tile[][];
  const tricks = winners.map((w, i) => won(w, plays[i] ?? []));
  return { ...base, hands, tricks, trick: [], turn: winners.at(-1) ?? 2 };
}

test("the trick that loses the bidder one more than the bid can spare sets it: good news for you, bad for the bidder", () => {
  const set = afterTricks([0, 1, 0]);
  const yours = setAlertOf(fromView(moonView(set, 2)));
  assert.deepEqual(yours, { bidder: 2, by: 0, tile: "55", yours: true });
  if (yours !== null) assert.equal(setWords(yours, "You"), "You're set");
  const theirs = setAlertOf(fromView(moonView(set, 1)));
  assert.equal(theirs?.yours, false);
  if (theirs !== null) assert.equal(setWords(theirs, "P3"), "P3 is set!");
});

test("no alert before the set, nor on a trick the bidder takes after it, nor once it is past", () => {
  assert.equal(setAlertOf(fromView(moonView(afterTricks([0, 1]), 0))), null, "two lost: a bid of 5 can spare two");
  assert.equal(setAlertOf(fromView(moonView(afterTricks([0, 1, 2]), 0))), null, "the bidder took the trick");
  assert.equal(setAlertOf(fromView(moonView(afterTricks([0, 1, 0, 1]), 0))), null, "set a trick earlier");
  assert.equal(setAlertOf(fromView(moonView(afterTricks([2, 0, 1]), 0))), null, "two lost of three");
});

test("the host's bots wait longer after the trick that sets the bidder", () => {
  const match = (game: MoonState): Match =>
    ({ game, log: [{ n: 0, event: { type: "trickWon", seat: 1, points: 1 } }] }) as unknown as Match;
  assert.equal(justSet(afterTricks([0, 1, 0])), true);
  assert.equal(justSet(afterTricks([0, 1])), false);
  assert.equal(pauseBefore(match(afterTricks([0, 1, 0])), PACING), PACING.afterTrickMs + (PACING.afterSetMs ?? 0));
  assert.equal(pauseBefore(match(afterTricks([0, 1])), PACING), PACING.afterTrickMs);
});
