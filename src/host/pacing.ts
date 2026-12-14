// How fast a room moves on its own: the pause before a bot's move, how long a dropped player has to come back before
// a bot plays for them, and how long a room with nobody connected is kept. Bots wait so people can follow the play;
// after a trick, longer, to see who took it.

import type { GameState } from "../engine/games.ts";
import type { Match } from "./match.ts";

export interface Pacing {
  readonly botMs: number;
  readonly afterTrickMs: number;
  /** Texas Moon: more after the trick that sets the bidder, while the set alert shows (R-096). */
  readonly afterSetMs?: number;
  readonly graceMs: number;
  /** A room nobody has been connected to for this long is closed, game or not. */
  readonly idleMs: number;
}

export const PACING: Pacing = {
  botMs: 900,
  afterTrickMs: 1800,
  afterSetMs: 1500,
  graceMs: 30_000,
  idleMs: 12 * 60 * 60_000,
};

/** Whether the trick just taken set a Texas Moon bidder: one more trick lost than the bid could spare. */
export function justSet(game: GameState): boolean {
  if (game.game !== "moon" || game.high === null || game.high.bid === null) return false;
  const bidder = game.high.seat;
  const last = game.tricks.at(-1);
  if (last === undefined || last.winner === bidder) return false;
  const lost = game.tricks.filter((t) => t.winner !== bidder).length;
  return lost === game.tricks.length + (game.hands[bidder]?.length ?? 0) - game.high.bid.tricks + 1;
}

/** How long a bot waits before its move: longer after a trick, longer still after one that set the bidder. */
export function pauseBefore(match: Match, pacing: Pacing): number {
  if (match.log.at(-1)?.event.type !== "trickWon") return pacing.botMs;
  return pacing.afterTrickMs + (justSet(match.game) ? (pacing.afterSetMs ?? 0) : 0);
}
