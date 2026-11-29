// How fast a room moves on its own: the pause before a bot's move, and how long a dropped player has to come back
// before a bot plays for them. Bots wait so people can follow the play; after a trick, longer, to see who took it.

export interface Pacing {
  readonly botMs: number;
  readonly afterTrickMs: number;
  readonly graceMs: number;
}

export const PACING: Pacing = { botMs: 900, afterTrickMs: 1800, graceMs: 30_000 };
