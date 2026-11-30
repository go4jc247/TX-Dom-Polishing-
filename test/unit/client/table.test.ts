// The table model against real games: stepping a seat's table through the events of a move must land exactly on the
// table made from that seat's next view, so the animation always ends where the truth is. Texas 42's four seats, and
// Tennessee 51's six: the turn goes round, the auction ends and the hands are counted by the game's own table.

import assert from "node:assert/strict";
import { test } from "node:test";
import { GAMES as RULES } from "../../../src/engine/games.ts";
import { seatsOf } from "../../../src/engine/seats.ts";
import { newGame } from "../../../src/engine/t42/game.ts";
import type { Ruleset } from "../../../src/engine/t42/ruleset.ts";
import { T42 } from "../../../src/engine/t42/ruleset.ts";
import { TN51 } from "../../../src/engine/tn51/ruleset.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { GameEvent, GameState } from "../../../src/engine/t42/state.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { Table } from "../../../src/client/ui/table.ts";
import { fromView, step } from "../../../src/client/ui/table.ts";
import { ALL_KINDS, GAMES, randomGame } from "./games.ts";

/** Fewer than Texas 42's: six seats' tables are checked after every move. */
const TN51_GAMES = 20;

/**
 * Each seat's table stepped through `events` from `before` equals the table of its view of `after`, but for the
 * legal moves, which a stepped table never has, and the new hand after a deal, which no event carries.
 */
function assertSteps(before: GameState, events: readonly GameEvent[], after: GameState): void {
  const dealt = events.some((e) => e.type === "dealt");
  for (const seat of seatsOf(RULES[before.game].seatRing)) {
    const stepped = events.reduce<Table>(step, fromView(view(before, seat)));
    const truth = fromView(view(after, seat));
    assert.deepEqual(stepped.legal, []);
    if (dealt) assert.deepEqual(stepped.hand, []);
    const unknown = dealt ? { legal: truth.legal, hand: truth.hand } : { legal: truth.legal };
    assert.deepEqual({ ...stepped, ...unknown }, truth, `seat ${seat} after ${events.map((e) => e.type).join(",")}`);
  }
}

/**
 * Every move of game `n` is checked on its own, and each hand's end, the next deal and its first bid are checked again
 * as one batch, as a seat that was away gets them.
 */
function checkGame(n: number, seen: Set<string>, ruleset: Ruleset = T42): void {
  let away: { from: GameState; events: GameEvent[] } | null = null;
  for (const { before, events, after, host } of randomGame(n, ruleset)) {
    for (const event of events) seen.add(event.type);
    assertSteps(before, events, after);
    if (away !== null) away.events.push(...events);
    if (away !== null && !host) {
      assertSteps(away.from, away.events, after);
      away = null;
    }
    if (after.phase === "handOver") away = { from: before, events: [...events] };
  }
}

test("stepping through every move's events lands on the next view, for every seat", () => {
  const seen = new Set<string>();
  for (let n = 1; n <= GAMES; n += 1) checkGame(n, seen);
  for (const kind of ALL_KINDS) assert.ok(seen.has(kind), `no game reached ${kind}`);
});

test("Tennessee 51: stepping through every move's events lands on the next view, for all six seats", () => {
  const seen = new Set<string>();
  for (let n = 1; n <= TN51_GAMES; n += 1) checkGame(n, seen, TN51);
  for (const kind of ALL_KINDS) assert.ok(seen.has(kind), `no Tennessee 51 game reached ${kind}`);
});

test("a Tennessee 51 deal fills six hands of six, and the turn goes round past seat 3 to seat 0 after the dealer", () => {
  const start = newGame(TN51, DEFAULT_OPTIONS, [3, 1, 0, 0]);
  const table = fromView(view(start.state, 4));
  assert.deepEqual(table.shown, [null, null, null, null, null, null]);
  const dealt = step(table, { type: "dealt", handNo: 2, dealer: 5 });
  assert.deepEqual(dealt.handCounts, [6, 6, 6, 6, 6, 6]);
  assert.deepEqual(dealt.shown, [null, null, null, null, null, null]);
  assert.equal(dealt.turn, 0);
  assert.equal(step(dealt, { type: "passed", seat: 3 }).turn, 4);
});

test("a deal clears the table but can't show the new hand", () => {
  const start = newGame(T42, DEFAULT_OPTIONS, [3, 1, 0, 0]);
  const table = fromView(view(start.state, 0));
  const dealt = step(table, { type: "dealt", handNo: 2, dealer: 1 });
  assert.deepEqual(dealt.hand, []);
  assert.deepEqual(dealt.handCounts, [7, 7, 7, 7]);
  assert.equal(dealt.turn, 2);
});
