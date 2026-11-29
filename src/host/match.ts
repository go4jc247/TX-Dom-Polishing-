// One game in a room, as plain data: the engine state, the seed and moves it can be replayed from, and its events,
// numbered on from the room's earlier games so a client can tell what it missed. Pure functions; the room does the
// sending and the timing.

import type { Seed } from "../engine/rng.ts";
import type { Seat } from "../engine/seats.ts";
import { apply, applyHost, newGame } from "../engine/t42/game.ts";
import { findMove } from "../engine/t42/moves.ts";
import type { Options } from "../engine/t42/options.ts";
import type { Action, Applied, ApplyResult, GameEvent, GameState } from "../engine/t42/state.ts";

export interface LoggedEvent {
  readonly n: number;
  readonly event: GameEvent;
}

/** A player's move, or the host dealing the next hand with a fresh seed. */
export type Move = { readonly seat: Seat; readonly action: Action } | { readonly deal: Seed };

export interface Match {
  readonly game: GameState;
  /** The game's first seed; with `moves` it replays the whole game. */
  readonly seed: Seed;
  readonly moves: readonly Move[];
  readonly log: readonly LoggedEvent[];
  /** The number the next event will get. */
  readonly nextEvent: number;
}

/** A match after a step, and the step's events with their numbers. */
export interface Step {
  readonly match: Match;
  readonly events: readonly LoggedEvent[];
}

export type Refusal = Extract<ApplyResult, { ok: false }>;

function advance(match: Match, applied: Applied, move: Move): Step {
  const events = applied.events.map((event, i) => ({ n: match.nextEvent + i, event }));
  const next: Match = {
    game: applied.state,
    seed: match.seed,
    moves: [...match.moves, move],
    log: [...match.log, ...events],
    nextEvent: match.nextEvent + events.length,
  };
  return { match: next, events };
}

/** A new game; its events are numbered from `firstEvent`. */
export function startMatch(options: Options, seed: Seed, firstEvent: number): Step {
  const dealt = newGame(options, seed);
  const events = dealt.events.map((event, i) => ({ n: firstEvent + i, event }));
  const match = { game: dealt.state, seed, moves: [], log: events, nextEvent: firstEvent + events.length };
  return { match, events };
}

/** `seat` makes the move `sent` (untrusted), if the engine accepts it. */
export function playMove(match: Match, seat: Seat, sent: unknown): Step | Refusal {
  const result = apply(match.game, seat, sent);
  if (!result.ok) return result;
  const action = findMove(match.game, seat, sent);
  if (action === null) throw new Error("the engine accepted a move it doesn't list");
  return advance(match, result, { seat, action });
}

export function dealNext(match: Match, seed: Seed): Step {
  const result = applyHost(match.game, { type: "nextHand", seed });
  if (!result.ok) throw new Error(`can't deal now: ${result.message}`);
  return advance(match, result, { deal: seed });
}

/** A move as kept on disk: the action is checked again by the engine when the match is replayed. */
export type SavedMove = { readonly seat: Seat; readonly action: unknown } | { readonly deal: Seed };

function replayMove(match: Match, move: SavedMove): Match | string {
  if ("deal" in move) {
    return match.game.phase === "handOver" ? dealNext(match, move.deal).match : "a deal before the hand was over";
  }
  const step = playMove(match, move.seat, move.action);
  return "ok" in step ? step.message : step.match;
}

/** A match played again from its first seed and moves, or why a move was refused (the rules changed since). */
export function replayMatch(
  options: Options,
  seed: Seed,
  firstEvent: number,
  moves: readonly SavedMove[],
): Match | string {
  let match = startMatch(options, seed, firstEvent).match;
  for (const [i, move] of moves.entries()) {
    const next = replayMove(match, move);
    if (typeof next === "string") return `move ${i}: ${next}`;
    match = next;
  }
  return match;
}

/** The number of the match's first event. */
export function firstEventOf(match: Match): number {
  return match.log[0]?.n ?? match.nextEvent;
}

/**
 * The logged events after event `after`. None when some of those are no longer kept (the client was in an earlier
 * game): a partial list with a gap would look complete, so the client is left to start again from the view.
 */
export function eventsAfter(match: Match, after: number): Step["events"] {
  const first = match.log[0];
  if (first !== undefined && first.n > after + 1) return [];
  return match.log.filter((e) => e.n > after);
}
