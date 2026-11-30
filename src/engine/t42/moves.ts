// The moves a seat may make right now. `apply` accepts a move only when it matches one listed here, and then uses the
// listed copy, so what the engine accepts and what it offers can't drift apart, and a client's malformed or padded
// action is never stored.

import type { Seat } from "../seats.ts";
import { bidChoices, contractChoices } from "./bidding.ts";
import type { Contract } from "../core/contract.ts";
import { canLayDown, playableTiles } from "./play.ts";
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
  if (state.callPending) {
    return [
      { type: "callDouble", call: true },
      { type: "callDouble", call: false },
    ];
  }
  const plays: Action[] = playableTiles(state, seat).map((tile) => ({ type: "play", tile }));
  return canLayDown(state, seat) ? [...plays, { type: "layDown" }] : plays;
}

/** Every move `seat` may make now, each one accepted by `apply`. */
export function legalActions(state: GameState, seat: Seat): Action[] {
  if (seat !== state.turn) return [];
  switch (state.phase) {
    case "bidding": {
      const high = state.high?.bid ?? null;
      const bids: Action[] = bidChoices(rulesetOf(state.game), high, state.options).map((bid) => ({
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

/** Whether `given` has every field of `known` with the same value (fields `known` lacks are ignored). */
function matches(known: unknown, given: unknown): boolean {
  if (typeof known !== "object" || known === null) return known === given;
  if (typeof given !== "object" || given === null) return false;
  const fields = new Map(Object.entries(given));
  return Object.entries(known).every(([field, value]) => matches(value, fields.get(field)));
}

/** The listed move `action` asks for, or null when it isn't one of `seat`'s moves now. */
export function findMove(state: GameState, seat: Seat, action: unknown): Action | null {
  return legalActions(state, seat).find((move) => matches(move, action)) ?? null;
}
