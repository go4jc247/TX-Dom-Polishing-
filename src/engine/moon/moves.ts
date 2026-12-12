// The moves a seat may make right now in Texas Moon. `apply` accepts a move only when it matches one listed here, and
// then uses the listed copy (core/moves.ts).

import type { Seat } from "../seats.ts";
import { findListed, outOfTurnMoves, playMoves } from "../core/moves.ts";
import { moonBidChoices, moonContractChoices } from "./bidding.ts";
import { moonLayDownClaim, playableTiles } from "./play.ts";
import type { MoonAction, MoonState } from "./state.ts";
import { widowMoves } from "./widow.ts";

function playActions(state: MoonState, seat: Seat): MoonAction[] {
  const { callPending } = state;
  const claim = moonLayDownClaim(state, seat);
  return playMoves({ callPending, playable: playableTiles(state, seat), canLayDown: claim !== null, claim });
}

/** Every move `seat` may make now, each one accepted by `apply`. */
export function legalMoonActions(state: MoonState, seat: Seat): MoonAction[] {
  // Out of turn, a seat may only lay down (R-068).
  if (seat !== state.turn) {
    const claim = (): ReturnType<typeof moonLayDownClaim> => moonLayDownClaim(state, seat);
    return outOfTurnMoves(state.phase, () => claim() !== null, claim);
  }
  switch (state.phase) {
    case "bidding": {
      const bids: MoonAction[] = moonBidChoices(state.high?.bid ?? null).map((bid) => ({ type: "bid", bid }));
      return [...bids, { type: "pass" }];
    }
    case "widow":
      return widowMoves(state, seat);
    case "contract":
      return moonContractChoices(state.options).map((contract) => ({ type: "contract", contract }));
    case "play":
      return playActions(state, seat);
    case "handOver":
    case "gameOver":
      return [];
  }
}

/** The listed move `action` asks for, or null when it isn't one of `seat`'s moves now. */
export function findMoonMove(state: MoonState, seat: Seat, action: unknown): MoonAction | null {
  return findListed(legalMoonActions(state, seat), action);
}
