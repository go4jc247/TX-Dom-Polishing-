// The moves a seat may make right now. `apply` accepts a move only when it matches one listed here, and then uses the
// listed copy, so what the engine accepts and what it offers can't drift apart, and a client's malformed or padded
// action is never stored.

import type { Seat } from "../seats.ts";
import { bidChoices, contractChoices } from "./bidding.ts";
import type { Contract } from "../core/contract.ts";
import { findListed, outOfTurnMoves, playMoves } from "../core/moves.ts";
import { canLayDown, layDownClaim, playableTiles } from "./play.ts";
import { opponentsOf } from "./ruleset.ts";
import { rulesetOf } from "./rulesets.ts";
import type { Action, GameState } from "./state.ts";

export type ContractMove = Extract<Action, { readonly type: "contract" }>;

/** The contracts the auction's winner may name: what their winning bid allows, given the bid it beat. */
function openContracts(state: GameState): Contract[] {
  const made = state.bids.flatMap((entry) => (entry.bid === null ? [] : [entry.bid]));
  const won = made.at(-1);
  if (won === undefined) return [];
  return contractChoices(rulesetOf(state.game), won, made.at(-2) ?? null, state.options);
}

/** Each contract the bid winner may name, a Nello once for each opponent they may choose to sit out. */
export function contractMoves(state: GameState): ContractMove[] {
  const rules = rulesetOf(state.game);
  const bidder = state.high?.seat ?? null;
  return openContracts(state).flatMap((contract): ContractMove[] => {
    if (contract.kind !== "nello" || !rules.nelloOpponentSitsOut || bidder === null) {
      return [{ type: "contract", contract }];
    }
    return opponentsOf(rules, bidder).map((opponentOut) => ({ type: "contract", contract, opponentOut }));
  });
}

function playActions(state: GameState, seat: Seat): Action[] {
  const { callPending } = state;
  const claim = layDownClaim(state, seat);
  return playMoves({ callPending, playable: playableTiles(state, seat), canLayDown: claim !== null, claim });
}

/** Every move `seat` may make now, each one accepted by `apply`. */
export function legalActions(state: GameState, seat: Seat): Action[] {
  // Out of turn, a seat may only lay down (R-068).
  if (seat !== state.turn) {
    return outOfTurnMoves(
      state.phase,
      () => canLayDown(state, seat),
      () => layDownClaim(state, seat),
    );
  }
  switch (state.phase) {
    case "bidding": {
      const high = state.high?.bid ?? null;
      const bids: Action[] = bidChoices(rulesetOf(state.game), high).map((bid) => ({
        type: "bid",
        bid,
      }));
      return [...bids, { type: "pass" }];
    }
    case "contract":
      return contractMoves(state);
    case "play":
      return playActions(state, seat);
    case "handOver":
    case "gameOver":
      return [];
  }
}

/** The listed move `action` asks for, or null when it isn't one of `seat`'s moves now. */
export function findMove(state: GameState, seat: Seat, action: unknown): Action | null {
  return findListed(legalActions(state, seat), action);
}
