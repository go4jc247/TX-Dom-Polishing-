// A Texas Moon room's best-of match (John, 2026-12-11). A made shoot can end a Moon game in one hand, so after a game
// anyone may offer to make it the best of three, the game just played counting as the first; every player at the table
// must agree (bots always do). Once someone has won the match it can go on as the best of five, of seven, and so on,
// the games already won still counting. Plain data, so the room saves it with the rest of its record.

import type { GameId } from "../engine/games.ts";
import type { PerSeat, Seat } from "../engine/seats.ts";

/** A best-of match: the games each seat has won, and how many it takes (best of 3: 2, best of 5: 3). */
export interface Series {
  readonly target: number;
  readonly wins: PerSeat<number>;
}

/** A best-of offered and not yet started: the wins it would take, and who has agreed. */
export interface SeriesOffer {
  readonly target: number;
  readonly agreed: readonly Seat[];
}

/** Games in a best-of that takes `target` wins: 2 is the best of 3. */
export const bestOf = (target: number): number => 2 * target - 1;

/** Best-of matches are Texas Moon's only. */
export const hasSeries = (game: GameId): boolean => game === "moon";

/** Who has won the match: the seat that reached its target; null while it goes on, or with none. */
export function seriesWinner(series: Series | null): Seat | null {
  if (series === null) return null;
  const seat = series.wins.findIndex((w) => w >= series.target);
  return seat === -1 ? null : (seat as Seat);
}

/** The wins the next best-of offered would take: the best of 3 with none on, one more game once one is won; null
 * while a match is being played. */
export function nextTarget(series: Series | null): number | null {
  if (series === null) return 2;
  return seriesWinner(series) === null ? null : series.target + 1;
}

/** The match after a game won by `winner` (none on a tie): unchanged with no match on, or once it is won. */
export function afterGame(series: Series | null, winner: Seat | null): Series | null {
  if (series === null || winner === null || seriesWinner(series) !== null) return series;
  return { ...series, wins: series.wins.map((w, seat) => (seat === winner ? w + 1 : w)) };
}

/** The match an agreed offer starts or goes on with: a new one counts the game just won by `lastWinner`. */
export function agreed(series: Series | null, offer: SeriesOffer, seats: number, lastWinner: Seat | null): Series {
  if (series !== null) return { target: offer.target, wins: series.wins };
  const wins = Array.from({ length: seats }, (_, seat) => (seat === lastWinner ? 1 : 0));
  return { target: offer.target, wins: wins as unknown as PerSeat<number> };
}

/** Whether everyone who must agree has: each player at the table who is connected and not covered by a bot. */
export function allAgreed(offer: SeriesOffer, players: readonly Seat[]): boolean {
  return players.every((seat) => offer.agreed.includes(seat));
}
