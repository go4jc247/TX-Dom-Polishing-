// Texas Moon throws (John, 2026-12-14): a tile is worth what it can still catch, so dead tiles go first, and a live
// tile is kept safe by another of its suit.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import type { Trick } from "../../../../src/engine/core/trick.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { knowMoon } from "../../../../src/engine/ai/moon/play.ts";
import { catches, deadFirst, handWorth } from "../../../../src/engine/ai/moon/throw.ts";
import { bidderOdds, handSense, weightedDeals } from "../../../../src/engine/ai/moon/bidder-read.ts";
import type { MoonAction, MoonState } from "../../../../src/engine/moon/state.ts";
import { applyMoon } from "../../../../src/engine/moon/game.ts";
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

test("a bidder's hand that would rather have kept the face-up tile makes less sense than one that discarded its worst", () => {
  // Sixes trump, bid 5. Discarding the 0-0 and keeping the 6-6 makes sense; discarding the 6-6 for the 0-0 doesn't.
  const base = moonInPlay({
    hands: [[], [], []],
    widow: "00",
    bidder: 2,
    bid: { tricks: 5, shoot: false },
    contract: { kind: "pip", pip: 6 },
  });
  const view = moonView(base, 0);
  const sensible = handSense(view, ["66", "65", "64", "63", "55", "44", "21"], "00");
  const odd = handSense(view, ["00", "65", "64", "63", "55", "44", "21"], "66");
  assert.ok(sensible > odd, `${sensible} > ${odd}`);
});

test("against an open bid, a Moon bot reads the bidder's likely tiles: each a chance between 0 and 1", () => {
  const view = moonView(johnsHand(), 1);
  const odds = bidderOdds(weightedDeals(view, knowMoon(view)), knowMoon(view));
  assert.ok(odds !== null);
  for (const p of odds.values()) assert.ok(p > 0 && p <= 1);
});

test("against a shoot, the player keeps its protectors' protectors and sets the moon (John's bug report)", () => {
  // Twos trump; the bidder leads 2-2, 5-2, 3-2, 1-1, 5-5, 4-4, 4-1. Seat 1 must throw the 3-3 and 6-1, use the 3-1 on
  // the 1-1 and the 5-1 on the 5-5, and keep the 5-4 to take the 4-1.
  let state: MoonState = moonInPlay({
    hands: [
      ["55", "52", "44", "41", "32", "22", "11"],
      ["62", "61", "54", "51", "43", "33", "31"],
      ["66", "65", "64", "53", "42", "21", "00"],
    ],
    widow: "63",
    bidder: 0,
    bid: { tricks: 7, shoot: true },
    contract: { kind: "pip", pip: 2 },
  });
  const leads: Tile[] = ["22", "52", "32", "11", "55", "44", "41"];
  while (state.phase === "play") {
    const view = moonView(state, state.turn);
    const action: MoonAction | null =
      state.turn !== 0
        ? chooseAction(view)
        : view.legal.some((a) => a.type === "callDouble")
          ? { type: "callDouble", call: false }
          : { type: "play", tile: leads[state.tricks.length] ?? "41" };
    const applied = action === null ? null : applyMoon(state, state.turn, action);
    if (applied === null || !applied.ok) assert.fail("a move was refused");
    state = applied.state;
  }
  assert.equal(state.result?.made, false);
  assert.equal(state.result?.tricks[1], 1);
});

test("between throws equally good, the pick follows the position's number, not always the first in hand (John)", () => {
  // Three dead tiles: nothing is left for any of them to catch, and nothing can call for them.
  const k = { ...knowMoon(moonView(johnsHand(), 1)), hand: ["33", "22", "00"] as Tile[] };
  const picks = new Set([0, 1, 2].map((salt) => deadFirst(k, ["33", "22", "00"], false, null, salt)));
  assert.equal(picks.size, 3);
  assert.equal(deadFirst(k, ["33", "22", "00"], false, null, 4), deadFirst(k, ["33", "22", "00"], false, null, 4));
});

test("with blanks trump the bidder plays its doubles first and saves the 0-0 to get back in (John)", () => {
  const state = moonInPlay({
    hands: [
      ["66", "55", "44", "33", "62", "00", "21"],
      ["65", "64", "54", "53", "43", "42", "41"],
      ["63", "61", "52", "51", "32", "31", "11"],
    ],
    widow: "22",
    bidder: 0,
    bid: { tricks: 5, shoot: false },
    contract: { kind: "pip", pip: 0 },
  });
  const action = chooseAction(moonView(state, 0));
  assert.equal(action?.type, "play");
  assert.notEqual(action?.type === "play" ? action.tile : null, "00");
  assert.ok(action?.type === "play" && action.tile[0] === action.tile[1], "a double first");
});
