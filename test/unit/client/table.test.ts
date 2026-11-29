// The table model against real games: stepping a seat's table through the events of a move must land exactly on the
// table made from that seat's next view, so the animation always ends where the truth is.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { RngState } from "../../../src/engine/rng.ts";
import { next, seedRng } from "../../../src/engine/rng.ts";
import { SEATS } from "../../../src/engine/seats.ts";
import { apply, applyHost, newGame } from "../../../src/engine/t42/game.ts";
import { legalActions } from "../../../src/engine/t42/moves.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { Action, Applied, ApplyResult, GameEvent, GameState } from "../../../src/engine/t42/state.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { Table } from "../../../src/client/ui/table.ts";
import { fromView, step } from "../../../src/client/ui/table.ts";

const GAMES = 60;

function accepted(result: ApplyResult): Applied {
  if (!result.ok) throw new assert.AssertionError({ message: `refused: ${result.message}` });
  return result;
}

/**
 * Each seat's table stepped through `events` from `before` equals the table of its view of `after`, but for the
 * legal moves, which a stepped table never has, and the new hand after a deal, which no event carries.
 */
function assertSteps(before: GameState, events: readonly GameEvent[], after: GameState): void {
  const dealt = events.some((e) => e.type === "dealt");
  for (const seat of SEATS) {
    const stepped = events.reduce<Table>(step, fromView(view(before, seat)));
    const truth = fromView(view(after, seat));
    assert.deepEqual(stepped.legal, []);
    if (dealt) assert.deepEqual(stepped.hand, []);
    const unknown = dealt ? { legal: truth.legal, hand: truth.hand } : { legal: truth.legal };
    assert.deepEqual({ ...stepped, ...unknown }, truth, `seat ${seat} after ${events.map((e) => e.type).join(",")}`);
  }
}

/** A random legal move; lays down whenever it may and passes half the time, so lay-downs and throw-ins come up. */
function pick(legal: readonly Action[], draw: (count: number) => number): Action {
  const layDown = legal.find((a) => a.type === "layDown");
  const pass = legal.find((a) => a.type === "pass");
  const action = layDown ?? (pass !== undefined && draw(2) === 0 ? pass : legal[draw(legal.length)]);
  if (action === undefined) throw new Error("no legal move");
  return action;
}

/**
 * One random game to its end. Every move is checked on its own, and each hand's end, the next deal and its first bid
 * are checked again as one batch, as a seat that was away gets them.
 */
function playGame(n: number, seen: Set<string>): void {
  let rng: RngState = seedRng([n, 7, 0, 0]);
  const draw = (count: number): number => {
    const [value, rest] = next(rng);
    rng = rest;
    return value % count;
  };
  let state = newGame({ ...DEFAULT_OPTIONS, marksToWin: 3 }, [n, 1, 0, 0]).state;
  let away: { from: GameState; events: GameEvent[] } | null = null;
  for (let moves = 0; state.phase !== "gameOver"; moves += 1) {
    if (moves > 2000) throw new Error("game did not end");
    const host = state.phase === "handOver";
    const { state: after, events } = accepted(
      host
        ? applyHost(state, { type: "nextHand", seed: [n, moves, 0, 0] })
        : apply(state, state.turn, pick(legalActions(state, state.turn), draw)),
    );
    for (const event of events) seen.add(event.type);
    assertSteps(state, events, after);
    if (away !== null) away.events.push(...events);
    if (away !== null && !host) {
      assertSteps(away.from, away.events, after);
      away = null;
    }
    if (after.phase === "handOver") away = { from: state, events: [...events] };
    state = after;
  }
}

test("stepping through every move's events lands on the next view, for every seat", () => {
  const seen = new Set<string>();
  for (let n = 1; n <= GAMES; n += 1) playGame(n, seen);
  for (const type of [
    "dealt",
    "bid",
    "passed",
    "thrownIn",
    "contractSet",
    "doubleCall",
    "played",
    "trickWon",
    "laidDown",
    "handEnded",
    "gameEnded",
  ]) {
    assert.ok(seen.has(type), `no game reached ${type}`);
  }
});

test("a deal clears the table but can't show the new hand", () => {
  const start = newGame(DEFAULT_OPTIONS, [3, 1, 0, 0]);
  const table = fromView(view(start.state, 0));
  const dealt = step(table, { type: "dealt", handNo: 2, dealer: 1 });
  assert.deepEqual(dealt.hand, []);
  assert.deepEqual(dealt.handCounts, [7, 7, 7, 7]);
  assert.equal(dealt.turn, 2);
});
