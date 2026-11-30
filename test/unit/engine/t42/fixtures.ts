// Builders for engine tests: a hand in play with chosen tiles, and helpers to apply moves and insist they worked.

import assert from "node:assert/strict";
import type { Seed } from "../../../../src/engine/rng.ts";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import { atSeat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import type { Bid } from "../../../../src/engine/t42/bidding.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { apply, applyHost, newGame } from "../../../../src/engine/t42/game.ts";
import type { Ruleset } from "../../../../src/engine/t42/ruleset.ts";
import { T42, teamMatesOf } from "../../../../src/engine/t42/ruleset.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import type { Action, Applied, ApplyResult, GameEvent, GameState } from "../../../../src/engine/t42/state.ts";
import type { SeatView } from "../../../../src/engine/t42/view.ts";
import { view } from "../../../../src/engine/t42/view.ts";

/** A seed for tests. The host draws real ones from a crypto RNG; tests only need a fixed, distinct seed per number. */
export const testSeed = (n: number): Seed => [n, 0, 0, 0];

/** A player: the move it makes from a seat's view. */
export type Chooser = (v: SeatView) => Action | null;

/** A player of any game: it picks one of the moves its view lists. */
export type AnyGameChooser = <Move>(v: { readonly legal: readonly Move[] }) => Move | null;

/** A player that picks any legal move, in any game, from a small seeded generator so games repeat. */
export function randomPlayer(seed: number): AnyGameChooser {
  let s = seed;
  return (v) => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return v.legal[s % Math.max(1, v.legal.length)] ?? null;
  };
}

export interface PlaySetup {
  readonly hands: PerSeat<readonly Tile[]>;
  readonly bidder: Seat;
  readonly bid: Bid;
  readonly contract: Contract;
  readonly options?: Partial<Options>;
  readonly marks?: [number, number];
  /** The game; Texas 42 when not given. */
  readonly rules?: Ruleset;
  /** In a Tennessee 51 Nello, the opponent the bidder chose to sit out. */
  readonly opponentOut?: Seat;
}

/** Who sits out the hand set up: in Nello the bidder's team-mates and the chosen opponent, lowest first. */
function sittingOutIn(rules: Ruleset, setup: PlaySetup): Seat[] {
  if (setup.contract.kind !== "nello") return [];
  const out = teamMatesOf(rules, setup.bidder);
  if (setup.opponentOut !== undefined) out.push(setup.opponentOut);
  return out.sort((a, b) => a - b);
}

/** A hand ready for the bidder's first lead. */
export function inPlay(setup: PlaySetup): GameState {
  const options = { ...DEFAULT_OPTIONS, ...setup.options };
  const entry = { seat: setup.bidder, bid: setup.bid };
  const rules = setup.rules ?? T42;
  return {
    ...newGame(rules, options, testSeed(1)).state,
    phase: "play",
    hands: setup.hands,
    bids: [entry],
    high: entry,
    contract: setup.contract,
    sittingOut: sittingOutIn(rules, setup),
    turn: setup.bidder,
    marks: setup.marks ?? [0, 0],
  };
}

/** The result of a move that must have been accepted. */
export function accepted(result: ApplyResult, what = "the move"): Applied {
  if (result.ok) return result;
  throw new assert.AssertionError({ message: `${what} was refused: ${result.message}` });
}

/** Apply a move that must be legal. */
export function must(state: GameState, seat: Seat, action: Action): Applied {
  return accepted(apply(state, seat, action), `${JSON.stringify(action)} by seat ${seat}`);
}

/** Play tiles in order, each by whoever's turn it is. */
export function playAll(state: GameState, tiles: readonly Tile[]): Applied {
  let applied: Applied = { ok: true, state, events: [] };
  for (const tile of tiles) applied = must(applied.state, applied.state.turn, { type: "play", tile });
  return applied;
}

export interface Finished {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

/**
 * Plays a game of `rules` to the end with `players[seat]` choosing each move from its view; every move must be
 * accepted. The host deals each next hand from the seed.
 */
export function playGame(
  rules: Ruleset,
  seed: number,
  players: PerSeat<Chooser>,
  options: Options = DEFAULT_OPTIONS,
): Finished {
  let state = newGame(rules, options, testSeed(seed)).state;
  const events: GameEvent[] = [];
  for (let moves = 0; state.phase !== "gameOver"; moves++) {
    assert.ok(moves < 20_000, "the game should end");
    if (state.phase === "handOver") {
      const dealt = applyHost(state, { type: "nextHand", seed: [seed, state.handNo, 9, 9] });
      state = accepted(dealt, "dealing").state;
      continue;
    }
    const seat = state.turn;
    const action = atSeat(players, seat)(view(state, seat));
    assert.ok(action !== null, `seat ${seat} found no move in phase ${state.phase}`);
    const applied = accepted(apply(state, seat, action), `seat ${seat}'s ${JSON.stringify(action)}`);
    events.push(...applied.events);
    state = applied.state;
  }
  return { state, events };
}

export const pass: Action = { type: "pass" };
export const points = (n: number): Action => ({ type: "bid", bid: { points: n, marks: 1, nello: false } });

/**
 * Whether `move` was a move before R-031, when Nello went only with a bid of all the points (declared with it, or named
 * after winning it); `high` is the high bid of the view or state it was offered in. Recorded games and seeded random
 * games keep to these moves, so they play as they did.
 */
export function movedBeforeR031(rules: Ruleset, high: Bid | null | undefined, move: Action): boolean {
  if (move.type === "bid") return !move.bid.nello || move.bid.points === rules.allPoints;
  if (move.type === "contract" && move.contract.kind === "nello") return high?.points === rules.allPoints;
  return true;
}
