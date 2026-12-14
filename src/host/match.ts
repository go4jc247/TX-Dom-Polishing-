// One game in a room, as plain data: the engine state, the seed and moves it can be replayed from, and its events,
// numbered on from the room's earlier games so a client can tell what it missed. Pure functions; the room does the
// sending and the timing.

import type { Seed } from "../engine/rng.ts";
import type { Seat } from "../engine/seats.ts";
import type { Action, Applied, ApplyResult, GameEvent, GameId, GameState, Options, SeatView } from "../engine/games.ts";
import { GAMES, rulesOf } from "../engine/games.ts";
import type { Why } from "../engine/ai/why.ts";

export interface LoggedEvent {
  readonly n: number;
  readonly event: GameEvent;
}

/**
 * Who made a move and why, for the game's log (John, 2026-12-13): a bot's move (its own seat's, or a player's it
 * covers) is marked, with the bot's reasons; a player's own move has none.
 */
export interface MoveNote {
  readonly by?: "bot";
  readonly why?: Why;
}

/** A player's move, or the host dealing the next hand with a fresh seed. */
export type Move = ({ readonly seat: Seat; readonly action: Action } & MoveNote) | { readonly deal: Seed };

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

/** How a match begins: which game, its options, the first seed, and the number its first event gets. */
export interface MatchStart {
  readonly game: GameId;
  readonly options: Options;
  readonly seed: Seed;
  readonly firstEvent: number;
}

/** A new game. */
export function startMatch(start: MatchStart): Step {
  const { seed, firstEvent } = start;
  const dealt = GAMES[start.game].newGame(start.options, seed);
  const events = dealt.events.map((event, i) => ({ n: firstEvent + i, event }));
  const match = { game: dealt.state, seed, moves: [], log: events, nextEvent: firstEvent + events.length };
  return { match, events };
}

/** `seat` makes the move `sent` (untrusted), if the engine accepts it. */
export function playMove(match: Match, seat: Seat, sent: unknown, said: MoveNote = {}): Step | Refusal {
  const rules = rulesOf(match.game);
  const result = rules.apply(match.game, seat, sent);
  if (!result.ok) return result;
  const action = rules.findMove(match.game, seat, sent);
  if (action === null) throw new Error("the engine accepted a move it doesn't list");
  return advance(match, result, { seat, action, ...said });
}

/** What `seat` may see and do in the match now. */
export function viewOf(match: Match, seat: Seat): SeatView {
  return rulesOf(match.game).view(match.game, seat);
}

export function dealNext(match: Match, seed: Seed): Step {
  const result = rulesOf(match.game).applyHost(match.game, { type: "nextHand", seed });
  if (!result.ok) throw new Error(`can't deal now: ${result.message}`);
  return advance(match, result, { deal: seed });
}

/** A move as kept on disk: the action is checked again by the engine when the match is replayed. */
export type SavedMove = ({ readonly seat: Seat; readonly action: unknown } & MoveNote) | { readonly deal: Seed };

function replayMove(match: Match, move: SavedMove): Match | string {
  if ("deal" in move) {
    return match.game.phase === "handOver" ? dealNext(match, move.deal).match : "a deal before the hand was over";
  }
  const step = playMove(match, move.seat, move.action, {
    ...(move.by === undefined ? {} : { by: move.by }),
    ...(move.why === undefined ? {} : { why: move.why }),
  });
  return "ok" in step ? step.message : step.match;
}

/** A match played again from its first seed and moves, or why a move was refused (the rules changed since). */
export function replayMatch(start: MatchStart, moves: readonly SavedMove[]): Match | string {
  let match = startMatch(start).match;
  for (const [i, move] of moves.entries()) {
    const next = replayMove(match, move);
    if (typeof next === "string") return `move ${i}: ${next}`;
    match = next;
  }
  return match;
}

/** One hand's deal: every seat's tiles as dealt (and Texas Moon's widow), for a finished game's log (John). */
export interface Deal {
  readonly handNo: number;
  readonly dealer: Seat;
  readonly hands: GameState["hands"];
  readonly widow?: string;
}

/** Every hand's deal in a match played again from its first seed and moves, in order, or why a move was refused. */
export function replayDeals(start: MatchStart, moves: readonly SavedMove[]): Deal[] | string {
  let match = startMatch(start).match;
  const deals = [dealOf(match.game)];
  for (const [i, move] of moves.entries()) {
    const next = replayMove(match, move);
    if (typeof next === "string") return `move ${i}: ${next}`;
    match = next;
    if ("deal" in move) deals.push(dealOf(match.game));
  }
  return deals;
}

function dealOf(game: GameState): Deal {
  const deal = { handNo: game.handNo, dealer: game.dealer, hands: game.hands };
  return "widow" in game ? { ...deal, widow: game.widow } : deal;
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
