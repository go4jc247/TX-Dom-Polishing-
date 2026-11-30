// What one Texas Moon seat may know and do: its own hand, how many tiles the others hold, the public history of the
// hand, and its moves now. The widow is hidden from everyone while it lies face down, but for the bid winner, who sees
// it while deciding whether to trade a tile for it; once the widow spot turns face up its tile is everyone's to see.

import type { PerSeat, Seat } from "../seats.ts";
import { atSeat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { legalMoonActions } from "./moves.ts";
import type { MoonAction, MoonState } from "./state.ts";

export type MoonView = Omit<MoonState, "hands" | "widow"> & {
  readonly seat: Seat;
  readonly hand: readonly Tile[];
  readonly handCounts: PerSeat<number>;
  /** The tile in the widow spot, when this seat may see it; null while it is face down to them. */
  readonly widow: Tile | null;
  /** Every move this seat may make now; empty when it isn't their move. */
  readonly legal: readonly MoonAction[];
};

/** Whether `seat` may see the widow spot's tile: everyone once it is face up, the bid winner while choosing. */
function seesWidow(state: MoonState, seat: Seat): boolean {
  return state.widowShown || (state.phase === "widow" && state.high?.seat === seat);
}

export function moonView(state: MoonState, seat: Seat): MoonView {
  const { hands, widow, ...rest } = state;
  return {
    ...rest,
    seat,
    hand: atSeat(hands, seat),
    handCounts: hands.map((hand) => hand.length),
    widow: seesWidow(state, seat) ? widow : null,
    legal: legalMoonActions(state, seat),
  };
}
