// Texas Moon throws (John, 2026-12-14): a tile is worth what it can still catch, so dead tiles go first, and a live
// tile is kept safe by another of its suit.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import type { Trick } from "../../../../src/engine/core/trick.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { knowMoon } from "../../../../src/engine/ai/moon/play.ts";
import { catches, handWorth } from "../../../../src/engine/ai/moon/throw.ts";
import type { MoonState } from "../../../../src/engine/moon/state.ts";
import { moonView } from "../../../../src/engine/moon/view.ts";
import { moonInPlay } from "../moon/fixtures.ts";

const won =
  (winner: Seat) =>
  (tiles: readonly string[]): Trick => ({
    plays: tiles.map((tile, i) => ({ seat: ((2 + i) % 3) as Seat, tile: tile as Tile })),
    winner,
    points: 1,
  });

/** John's game VTPZR, hand 6: P3 bid 5 with ones trump and has made it; P2 holds the 6-6 and 0-0 as the 3-2 is led. */
function johnsHand(): MoonState {
  const played = [
    ["11", "31", "41"],
    ["61", "53", "51"],
    ["21", "55", "52"],
    ["44", "64", "42"],
    ["33", "43", "22"],
  ].map(won(2));
  const hands: PerSeat<readonly Tile[]> = [["65"], ["66", "00"], ["54"]];
  const base = moonInPlay({
    hands,
    widow: "62",
    bidder: 2,
    bid: { tricks: 5, shoot: false },
    contract: { kind: "pip", pip: 1 },
  });
  return {
    ...base,
    tricks: played,
    trick: [
      { seat: 2, tile: "32" },
      { seat: 0, tile: "63" },
    ],
    turn: 1,
  };
}

test("a Moon bot that can't win throws the 0-0, which catches nothing, and keeps the 6-6 for the 6-5 still out (John)", () => {
  assert.deepEqual(chooseAction(moonView(johnsHand(), 1)), { type: "play", tile: "00" });
});

test("the 0-0 catches nothing, and the 6-6 catches a six still out", () => {
  const k = knowMoon(moonView(johnsHand(), 1));
  assert.equal(catches(k, "00", ["65", "54"]), 0);
  assert.equal(catches(k, "66", ["65", "54"]), 1);
});

test("a live tile kept with another of its suit counts in full; alone where a higher tile may be led, half", () => {
  const k = knowMoon(moonView(johnsHand(), 1));
  // The rival may lead the 6-6, which would pull a lone six; the 6-2 beside the 6-5 protects it.
  assert.equal(handWorth({ ...k, contract: { kind: "noTrump" } }, ["65", "62"], ["66", "61"]), 2);
  assert.equal(handWorth({ ...k, contract: { kind: "noTrump" } }, ["65", "43"], ["66", "61"]), 0.5);
});
