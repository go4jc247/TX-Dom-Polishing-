// Matching a client's move to one the engine lists, for every game. A client can send anything, so a move is applied
// only when it is one of the seat's listed moves, and then the listed copy is used: what the engine accepts and what it
// offers can't drift apart, and a malformed or padded action is never stored.

import type { Seat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import type { LayDownClaim } from "./laydown.ts";

/** The moves of the play every game shares: answering Call for the Double, playing a tile, and laying down. */
export type PlayMove =
  | { readonly type: "callDouble"; readonly call: boolean }
  | { readonly type: "play"; readonly tile: Tile }
  | { readonly type: "layDown"; readonly claim?: LayDownClaim };

/** A seat's moves in the play: the call to answer when one is pending, else the tiles it may play and a lay-down. */
export function playMoves(seat: {
  readonly callPending: boolean;
  readonly playable: readonly Tile[];
  readonly canLayDown: boolean;
  /** Why the lay-down is certain, where the game says (Texas 42 and Tennessee 51). */
  readonly claim?: LayDownClaim | null;
}): PlayMove[] {
  if (seat.callPending) {
    return [
      { type: "callDouble", call: true },
      { type: "callDouble", call: false },
    ];
  }
  const plays: PlayMove[] = seat.playable.map((tile) => ({ type: "play", tile }));
  return seat.canLayDown ? [...plays, layDownMove(seat.claim)] : plays;
}

function layDownMove(claim: LayDownClaim | null | undefined): PlayMove {
  return claim === null || claim === undefined ? { type: "layDown" } : { type: "layDown", claim };
}

/** The moves of a seat whose turn it isn't: only a lay-down, in the play, when `mayLayDown` says so (R-068). */
export function outOfTurnMoves(
  phase: string,
  mayLayDown: () => boolean,
  claim: () => LayDownClaim | null = () => null,
): PlayMove[] {
  return phase === "play" && mayLayDown() ? [layDownMove(claim())] : [];
}

/** The move's type when it is one of `types` (an object keyed by every action type); null for junk. */
function sentType<Type extends string>(action: unknown, types: { readonly [K in Type]: unknown }): Type | null {
  if (typeof action !== "object" || action === null || !("type" in action)) return null;
  const type = action.type;
  return typeof type === "string" && Object.hasOwn(types, type) ? (type as Type) : null;
}

/** Whether `given` has every field of `known` with the same value (fields `known` lacks are ignored). */
function matches(known: unknown, given: unknown): boolean {
  if (typeof known !== "object" || known === null) return known === given;
  if (typeof given !== "object" || given === null) return false;
  const fields = new Map(Object.entries(given));
  return Object.entries(known).every(([field, value]) => matches(value, fields.get(field)));
}

/**
 * The listed move `action` asks for, or null when it isn't one of them. A lay-down's claim only says why it is
 * certain, so a lay-down is matched without it.
 */
export function findListed<Move>(legal: readonly Move[], action: unknown): Move | null {
  return legal.find((move) => matches(asked(move), action)) ?? null;
}

function asked(move: unknown): unknown {
  if (typeof move !== "object" || move === null || !("claim" in move)) return move;
  return Object.fromEntries(Object.entries(move).filter(([field]) => field !== "claim"));
}

export type ErrorCode = "wrongPhase" | "notYourTurn" | "illegal";

/** Why a move was refused. */
export interface Refusal {
  readonly ok: false;
  readonly code: ErrorCode;
  readonly message: string;
}

/** Where a game stands, as far as whose move of which kind it is. */
export interface Turn<Phase extends string> {
  readonly phase: Phase;
  readonly turn: Seat;
}

/**
 * The listed move `seat`'s sent `action` asks for, or why it is refused: it is no move at all, not one for this phase
 * (`phaseOf` gives each action type's phase), or not one of the moves `find` lists for it now (refused as not this
 * seat's turn when it is another's).
 */
export function checkMove<Phase extends string, Move extends { readonly type: string }>(
  table: Turn<Phase>,
  seat: Seat,
  action: unknown,
  phaseOf: { readonly [K in Move["type"]]: Phase },
  find: (action: unknown) => Move | null,
): { readonly move: Move } | Refusal {
  const type = sentType(action, phaseOf);
  if (type === null) return { ok: false, code: "illegal", message: "That isn't a move" };
  if (table.phase !== phaseOf[type])
    return { ok: false, code: "wrongPhase", message: `Can't ${type} during ${table.phase}` };
  // A seat may have a move out of turn (a lay-down, R-068), so the listed moves are asked first.
  const move = find(action);
  if (move !== null) return { move };
  if (seat !== table.turn) return { ok: false, code: "notYourTurn", message: "It isn't your turn" };
  return { ok: false, code: "illegal", message: "That move isn't allowed now" };
}
