// How fast a room moves on its own: the pause before a bot's move, how long a dropped player has to come back before
// a bot plays for them, and how long a room with nobody connected is kept. Bots wait so people can follow the play;
// after a trick, longer, to see who took it.

export interface Pacing {
  readonly botMs: number;
  readonly afterTrickMs: number;
  readonly graceMs: number;
  /** A room nobody has been connected to for this long is closed, game or not. */
  readonly idleMs: number;
}

export const PACING: Pacing = { botMs: 900, afterTrickMs: 1800, graceMs: 30_000, idleMs: 12 * 60 * 60_000 };
