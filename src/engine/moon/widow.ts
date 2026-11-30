// The widow (docs/RULES-MOON.md section 3): the bid winner, before naming trump, sees the widow and may trade any one
// tile of their hand for it, or keep their hand. Whichever tile is then left in the widow spot is turned face up to
// everyone for the rest of the hand, out of play.

import type { PerSeat, Seat } from "../seats.ts";
import { atSeat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { byHighFirst } from "../tiles.ts";
import type { MoonAction, MoonApplied, MoonState } from "./state.ts";
import { ok } from "./state.ts";

/** The bid winner's choices: trade any tile of their hand for the widow, or keep their hand. */
export function widowMoves(state: MoonState, seat: Seat): MoonAction[] {
  const swaps: MoonAction[] = atSeat(state.hands, seat).map((tile) => ({ type: "swap", tile }));
  return [...swaps, { type: "keep" }];
}

/** `seat` takes the widow into their hand and leaves `given` in its place. */
function traded(state: MoonState, seat: Seat, given: Tile): PerSeat<readonly Tile[]> {
  const hands: PerSeat<readonly Tile[]> = [...state.hands];
  const kept = atSeat(state.hands, seat).filter((t) => t !== given);
  hands[seat] = [...kept, state.widow].sort(byHighFirst);
  return hands;
}

/** The widow settled, `given` traded for it (null: the hand kept): the spot turns face up and the bidder names trump. */
export function settleWidow(state: MoonState, seat: Seat, given: Tile | null): MoonApplied {
  const hands = given === null ? state.hands : traded(state, seat, given);
  const widow = given ?? state.widow;
  const after: MoonState = { ...state, phase: "contract", hands, widow, widowShown: true, turn: seat };
  return ok(after, [{ type: "widowShown", seat, swapped: given !== null, shown: widow }]);
}
