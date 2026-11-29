// What one seat may know and do. A view holds that seat's own hand, how many tiles everyone else holds, the public
// history of the hand, and every move the seat may make right now; it never holds another seat's tiles until the
// hand's result shows them to everyone. The server sends each player only their own view.

import type { PerSeat, Seat } from "../seats.ts";
import { atSeat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { legalActions } from "./moves.ts";
import type { Action, GameState } from "./state.ts";

/**
 * Everything in the state but the hands (the hand's result shows every seat's unplayed tiles, but only once the hand
 * is over), plus this seat's own tiles, how many tiles each seat holds, and the moves this seat may make now.
 */
export type SeatView = Omit<GameState, "hands"> & {
  readonly seat: Seat;
  readonly hand: readonly Tile[];
  readonly handCounts: PerSeat<number>;
  /** Every move this seat may make now; empty when it isn't their move. */
  readonly legal: readonly Action[];
};

export function view(state: GameState, seat: Seat): SeatView {
  const { hands, ...rest } = state;
  return {
    ...rest,
    seat,
    hand: atSeat(hands, seat),
    handCounts: hands.map((hand) => hand.length),
    legal: legalActions(state, seat),
  };
}
