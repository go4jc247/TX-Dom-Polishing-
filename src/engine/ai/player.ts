// A bot as one answer for each phase that asks a seat for a move. Each game's bot is a Player; `movesBy` turns a view
// into the answer for its phase, so the phases are dispatched in one place for every game.

import type { Action } from "../t42/state.ts";
import type { SeatView } from "../t42/view.ts";

export interface Player {
  readonly bid: (view: SeatView) => Action | null;
  readonly contract: (view: SeatView) => Action | null;
  readonly play: (view: SeatView) => Action | null;
}

/** `player`'s move for the phase `view` is in; null in a phase where nobody moves. */
export function movesBy(player: Player, view: SeatView): Action | null {
  switch (view.phase) {
    case "bidding":
      return player.bid(view);
    case "contract":
      return player.contract(view);
    case "play":
      return player.play(view);
    case "handOver":
    case "gameOver":
      return null;
  }
}
