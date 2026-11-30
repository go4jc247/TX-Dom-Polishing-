// Builders for Texas Moon tests: a new game, a hand in play with chosen tiles, moves that must be accepted, whole games
// played by the players given, and the tiles a seat may know of, which the engine's and the host's hidden-information
// checks share.

import assert from "node:assert/strict";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import { atSeat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { applyMoon, applyMoonHost, newMoonGame } from "../../../../src/engine/moon/game.ts";
import { legalMoonActions } from "../../../../src/engine/moon/moves.ts";
import type {
  MoonAction,
  MoonApplied,
  MoonApplyResult,
  MoonBid,
  MoonEvent,
} from "../../../../src/engine/moon/state.ts";
import type { MoonState } from "../../../../src/engine/moon/state.ts";
import type { MoonView } from "../../../../src/engine/moon/view.ts";
import { moonView } from "../../../../src/engine/moon/view.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import { testSeed } from "../t42/fixtures.ts";

export const tricks = (n: number): MoonBid => ({ tricks: n, shoot: false });
export const SHOOT: MoonBid = { tricks: 7, shoot: true };
export const PASS: MoonAction = { type: "pass" };
export const bid = (b: MoonBid): MoonAction => ({ type: "bid", bid: b });

export function newMoon(n: number, options: Partial<Options> = {}): MoonState {
  return newMoonGame({ ...DEFAULT_OPTIONS, ...options }, testSeed(n)).state;
}

export function acceptedMoon(result: MoonApplyResult, what = "the move"): MoonApplied {
  if (result.ok) return result;
  throw new assert.AssertionError({ message: `${what} was refused: ${result.message}` });
}

/** Apply a move that must be legal. */
export function must(state: MoonState, seat: Seat, action: MoonAction): MoonApplied {
  return acceptedMoon(applyMoon(state, seat, action), `${JSON.stringify(action)} by seat ${seat}`);
}

/** Each seat in turn makes the next of `moves`; every one must be accepted. */
export function inTurn(start: MoonState, moves: readonly MoonAction[]): MoonApplied {
  let applied: MoonApplied = { ok: true, state: start, events: [] };
  for (const move of moves) {
    const next = must(applied.state, applied.state.turn, move);
    applied = { ...next, events: [...applied.events, ...next.events] };
  }
  return applied;
}

export interface MoonSetup {
  readonly hands: PerSeat<readonly Tile[]>;
  /** The tile left face up in the widow spot. */
  readonly widow: Tile;
  readonly bidder: Seat;
  readonly bid: MoonBid;
  readonly contract: Contract;
  readonly options?: Partial<Options>;
  readonly scores?: PerSeat<number>;
}

/** A hand ready for the bidder's first lead: the auction won, the widow settled and face up, trump named. */
export function moonInPlay(setup: MoonSetup): MoonState {
  const entry = { seat: setup.bidder, bid: setup.bid };
  return {
    ...newMoon(1, setup.options),
    phase: "play",
    hands: setup.hands,
    widow: setup.widow,
    widowShown: true,
    bids: [entry],
    high: entry,
    contract: setup.contract,
    turn: setup.bidder,
    scores: setup.scores ?? [0, 0, 0],
  };
}

/** Plays on until the hand is over: a seat with tiles in `chosen` plays them in order, any other its first legal tile. */
export function playOut(start: MoonState, chosen: Partial<Record<Seat, readonly Tile[]>> = {}): MoonApplied {
  const queues = new Map(Object.entries(chosen).map(([seat, tiles]) => [Number(seat), [...tiles]]));
  let applied: MoonApplied = { ok: true, state: start, events: [] };
  while (applied.state.phase === "play") {
    const { state } = applied;
    const tile = queues.get(state.turn)?.shift();
    const first = legalMoonActions(state, state.turn).find((a) => a.type !== "layDown");
    if (first === undefined) throw new Error(`seat ${state.turn} has no move`);
    const next = must(state, state.turn, tile === undefined ? first : { type: "play", tile });
    applied = { ...next, events: [...applied.events, ...next.events] };
  }
  return applied;
}

/** The tiles `seat` may know of: its hand, the tricks, the widow when it may see it, and the hands a result shows. */
export function knownTo(state: MoonState, seat: Seat): Set<Tile> {
  const known = new Set<Tile>([
    ...atSeat(state.hands, seat),
    ...state.tricks.flatMap((t) => t.plays.map((p) => p.tile)),
  ]);
  for (const play of state.trick) known.add(play.tile);
  const bidderChoosing = state.phase === "widow" && state.high?.seat === seat;
  if (state.widowShown || bidderChoosing) known.add(state.widow);
  for (const tile of state.result?.unplayed.flat() ?? []) known.add(tile);
  return known;
}

/** A Texas Moon player: the move it makes from a seat's view. */
export type MoonChooser = (v: MoonView) => MoonAction | null;

export interface FinishedMoon {
  readonly state: MoonState;
  readonly events: readonly MoonEvent[];
}

/**
 * Plays a Texas Moon game to the end with `players[seat]` choosing each move from its view; every move must be
 * accepted. The host deals each next hand from the seed.
 */
export function playMoonGame(
  seed: number,
  players: PerSeat<MoonChooser>,
  options: Partial<Options> = {},
): FinishedMoon {
  let state = newMoon(seed, options);
  const events: MoonEvent[] = [];
  for (let moves = 0; state.phase !== "gameOver"; moves++) {
    assert.ok(moves < 20_000, "the game should end");
    if (state.phase === "handOver") {
      const dealt = acceptedMoon(
        applyMoonHost(state, { type: "nextHand", seed: [seed, state.handNo, 7, 7] }),
        "dealing",
      );
      events.push(...dealt.events);
      state = dealt.state;
      continue;
    }
    const seat = state.turn;
    const action = atSeat(players, seat)(moonView(state, seat));
    if (action === null) throw new Error(`seat ${seat} found no move in phase ${state.phase}`);
    const applied = must(state, seat, action);
    events.push(...applied.events);
    state = applied.state;
  }
  return { state, events };
}
