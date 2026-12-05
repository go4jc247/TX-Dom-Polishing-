// The menu's Hint (E2): the move the bot would make for you now. The bot is given the table the client holds, which is
// your own seat's view (the server never sends another seat's hand), so a hint can't see what you couldn't. It thinks
// on the page's bot thread (R-043), so a long think never freezes the screen.

import type { Action } from "../../engine/games.ts";
import type { Thinker } from "../../host/sources.ts";
import type { Table } from "./table.ts";

/** Where the Hint's bot thinks; the screen is handed one and passes it on, so it never reaches into the host itself. */
export type { Thinker };

/** How long the suggestion stays marked, in milliseconds. */
export const HINT_MS = 2500;

/** A move as a key that two equal moves share. */
export function moveKey(action: Action): string {
  return JSON.stringify(action);
}

/**
 * Whether a hint may be asked for: the frame showing is the latest and it is your move (a lay-down offered out of
 * turn, R-068, isn't: its own card offers it).
 */
export function canHint(table: Table | null, latest: boolean): table is Table {
  return table !== null && latest && table.legal.some((a) => a.type !== "layDown");
}

/**
 * Asks `thinker` for the bot's move for you now; `done` gets it, or null when it isn't your move. Only a move the view
 * lists is ever suggested.
 */
export function askHint(
  table: Table | null,
  latest: boolean,
  thinker: Thinker,
  done: (action: Action | null) => void,
): void {
  if (!canHint(table, latest)) return done(null);
  thinker.think(table, (action) => {
    const key = action === null ? null : moveKey(action);
    done(table.legal.some((a) => moveKey(a) === key) ? action : null);
  });
}
