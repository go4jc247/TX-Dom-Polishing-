// Builders for engine tests: a hand in play with chosen tiles, and helpers to apply moves and insist they worked.

import assert from "node:assert/strict";
import type { Seed } from "../../../../src/engine/rng.ts";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import { partnerOf } from "../../../../src/engine/t42/table.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import type { Bid } from "../../../../src/engine/t42/bidding.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { apply, newGame } from "../../../../src/engine/t42/game.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import type { Action, Applied, ApplyResult, GameState } from "../../../../src/engine/t42/state.ts";
import type { SeatView } from "../../../../src/engine/t42/view.ts";

/** A seed for tests. The host draws real ones from a crypto RNG; tests only need a fixed, distinct seed per number. */
export const testSeed = (n: number): Seed => [n, 0, 0, 0];

/** A player: the move it makes from a seat's view. */
export type Chooser = (v: SeatView) => Action | null;

/** A player that picks any legal move, from a small seeded generator so games repeat. */
export function randomPlayer(seed: number): Chooser {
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
}

/** A hand ready for the bidder's first lead. */
export function inPlay(setup: PlaySetup): GameState {
  const options = { ...DEFAULT_OPTIONS, ...setup.options };
  const entry = { seat: setup.bidder, bid: setup.bid };
  return {
    ...newGame(T42, options, testSeed(1)).state,
    phase: "play",
    hands: setup.hands,
    bids: [entry],
    high: entry,
    contract: setup.contract,
    sittingOut: setup.contract.kind === "nello" ? [partnerOf(setup.bidder)] : [],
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

export const pass: Action = { type: "pass" };
export const points = (n: number): Action => ({ type: "bid", bid: { points: n, marks: 1, nello: false } });
