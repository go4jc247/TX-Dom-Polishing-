// A position for the solver: every hand open, the contract, the trick in progress and the score so far. A bot builds
// one per sampled deal; `positionOf` builds one from a full game state (every hand known), for tests and tools.

import type { Contract, Play } from "../../core/contract.ts";
import type { PerSeat, Seat, SeatRing } from "../../seats.ts";
import type { Tile } from "../../tiles.ts";
import type { GameState } from "../../t42/state.ts";
import { rulesetOf } from "../../t42/rulesets.ts";

export interface Position {
  readonly seatRing: SeatRing;
  /** The game's whole set. */
  readonly tiles: readonly Tile[];
  readonly contract: Contract;
  /** Every seat's tiles still in hand (a seat sitting out may hold any; they are never played). */
  readonly hands: PerSeat<readonly Tile[]>;
  /** The trick in progress, in the order played; empty when `leader` is about to lead. */
  readonly trick: readonly Play[];
  /** Who leads the trick in progress, or the next trick when none is in progress. */
  readonly leader: Seat;
  readonly sittingOut: readonly Seat[];
  readonly bidder: Seat;
  /** Points taken so far, by side (`seatRing.sideOf`). */
  readonly points: readonly number[];
  /** Call for the Double is in force on the trick in progress. */
  readonly doubleCalled: boolean;
  /** The next lead may call for the double: the table plays Call for the Double and it is the hand's first lead. */
  readonly callOpen: boolean;
}

/** The position of a partnership game in play, with a tile to play next (not while a call is pending). */
export function positionOf(state: GameState): Position {
  if (state.phase !== "play" || state.high === null || state.contract === null || state.callPending)
    throw new Error("a position needs a tile to be played next");
  const rules = rulesetOf(state.game);
  return {
    seatRing: rules.seatRing,
    tiles: rules.tiles,
    contract: state.contract,
    hands: state.hands,
    trick: state.trick,
    leader: state.trick[0]?.seat ?? state.turn,
    sittingOut: state.sittingOut,
    bidder: state.high.seat,
    points: state.points,
    doubleCalled: state.doubleCalled,
    callOpen: state.options.callForDouble && state.tricks.length === 0 && state.trick.length === 0,
  };
}
