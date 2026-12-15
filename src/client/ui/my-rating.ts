// Your own rating (R-101, John, 2026-12-15: "I think you should get a rating"): one Elo rating per game for the person
// on this device, on the same scale as the bot tournament's characters (tourney.ts), so the leaderboard can rank you
// among them. Every game you finish counts, single player and online; one left before its end doesn't. You are rated
// against the table as it sat: a bot by its character's tournament rating, a person at the starting 1500.

import type { GameId } from "../../engine/games.ts";
import { GAME_IDS } from "../../engine/games.ts";
import type { Seat } from "../../engine/seats.ts";
import { characterOf, CHARACTERS } from "../../engine/ai/characters.ts";
import type { SeatView } from "../../engine/games.ts";
import type { RoomInfo, SeatInfo } from "../../protocol/messages.ts";
import type { Tournament } from "./tourney.ts";

/** Where everyone starts, characters and you. */
export const START = 1500;
/** How fast your rating moves: the tournament's K. */
const K = 20;

export interface MyRecord {
  readonly rating: number;
  readonly won: number;
  readonly lost: number;
  readonly drawn: number;
}

export interface MyRating {
  readonly ratings: { readonly [Game in GameId]: MyRecord };
  /** The last game counted, as its room code and the number of its gameEnded event, so none is counted twice. */
  readonly last: string | null;
}

const FRESH: MyRecord = { rating: START, won: 0, lost: 0, drawn: 0 };

export function freshMyRating(): MyRating {
  return { ratings: { t42: FRESH, tn51: FRESH, moon: FRESH }, last: null };
}

const isRecord = (x: unknown): x is MyRecord =>
  typeof x === "object" &&
  x !== null &&
  ["rating", "won", "lost", "drawn"].every((k) => typeof (x as Record<string, unknown>)[k] === "number");

/** Your rating read back from storage; anything missing or broken starts again. */
export function myRatingFrom(text: string | null): MyRating {
  const fresh = freshMyRating();
  if (text === null) return fresh;
  try {
    const kept = JSON.parse(text) as Partial<MyRating>;
    const ratings = { ...fresh.ratings };
    for (const game of GAME_IDS) {
      const r = kept.ratings?.[game];
      if (isRecord(r)) ratings[game] = r;
    }
    return { ratings, last: typeof kept.last === "string" ? kept.last : null };
  } catch {
    return fresh;
  }
}

/** A seat's rating in a game: a bot's character's in the tournament, a person's the start. */
export function seatRating(seat: SeatInfo | undefined, game: GameId, standings: Tournament): number {
  if (seat?.kind !== "bot") return START;
  const i = CHARACTERS.indexOf(characterOf(seat.character));
  return i < 0 ? START : (standings[game].rating[i] ?? START);
}

/** A finished game as the rating needs it: the game, your seat, every seat's rating, and how each seat did. */
export interface Finished {
  readonly game: GameId;
  readonly me: Seat;
  readonly ratings: readonly number[];
  /** Texas 42 and Tennessee 51: the winning team (0 or 1, by seat parity); Texas Moon: each seat's final score. */
  readonly outcome: { readonly team: number } | { readonly scores: readonly number[] };
}

const expected = (mine: number, theirs: number): number => 1 / (1 + 10 ** ((theirs - mine) / 400));
const average = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

/**
 * Your rating after a finished game. In a partnership game your team, at its average, plays the other team at its; in
 * Texas Moon you play each other seat, a win against it where your final score is higher, a draw where it is equal.
 */
export function rated(mine: MyRating, f: Finished, key: string): MyRating {
  if (mine.last === key) return mine;
  const rec = mine.ratings[f.game];
  const me = f.ratings[f.me] ?? START;
  const pairs = pairsOf(f, me);
  const delta = pairs.reduce((sum, [them, score]) => sum + K * (score - expected(me, them)), 0) / pairs.length;
  const total = pairs.reduce((sum, [, score]) => sum + score, 0) / pairs.length;
  const next: MyRecord = {
    rating: rec.rating + delta,
    won: rec.won + (total > 0.5 ? 1 : 0),
    lost: rec.lost + (total < 0.5 ? 1 : 0),
    drawn: rec.drawn + (total === 0.5 ? 1 : 0),
  };
  return { ratings: { ...mine.ratings, [f.game]: next }, last: key };
}

/** The ratings you are measured against, each with your score against it: 1 won, 0 lost, 0.5 even. */
function pairsOf(f: Finished, me: number): [number, number][] {
  if ("team" in f.outcome) {
    const team = f.outcome.team;
    const side = (s: number): number => s % 2;
    const ours = f.ratings.filter((_, s) => side(s) === side(f.me) && s !== f.me);
    const theirs = f.ratings.filter((_, s) => side(s) !== side(f.me));
    const us = average([me, ...ours]);
    // Your share of the team's result, measured from the team's average to the other team's.
    return [[average(theirs) - us + me, side(f.me) === team ? 1 : 0]];
  }
  const scores = f.outcome.scores;
  const mine = scores[f.me] ?? 0;
  return f.ratings.flatMap((r, s): [number, number][] => {
    if (s === f.me) return [];
    const theirs = scores[s] ?? 0;
    return [[r, mine > theirs ? 1 : mine < theirs ? 0 : 0.5]];
  });
}

/** Your rank among the characters in a game, 1 the best; null before you have finished a game of it. */
export function myRank(rec: MyRecord, standings: Tournament, game: GameId): number | null {
  if (rec.won + rec.lost + rec.drawn === 0) return null;
  return 1 + standings[game].rating.filter((r) => r > rec.rating).length;
}

/**
 * The game you just finished, as your rating counts it, from your view at its end and the room's seats; null while the
 * game goes on. Its key, the room and the hand it ended on, counts it once however often its end is drawn.
 */
export function finishedGame(
  view: SeatView,
  room: RoomInfo,
  standings: Tournament,
): { readonly finished: Finished; readonly key: string } | null {
  if (view.phase !== "gameOver" || view.winner === null) return null;
  const ratings = room.seats.map((info, seat) => (seat === view.seat ? START : seatRating(info, view.game, standings)));
  const outcome = view.game === "moon" ? { scores: view.scores } : { team: view.winner };
  return {
    finished: { game: view.game, me: view.seat, ratings, outcome },
    key: `${room.code}:${view.handNo}:${view.game}`,
  };
}
