// The menu's Hint (E2): the move the bot would make for you now. The bot is given the table the client holds, which is
// your own seat's view (the server never sends another seat's hand), so a hint can't see what you couldn't.

import { chooseAction } from "../../engine/ai/bot.ts";
import type { Action } from "../../engine/t42/state.ts";
import type { Table } from "./table.ts";

/** How long the suggestion stays marked, in milliseconds. */
export const HINT_MS = 2500;

/** A move as a key that two equal moves share. */
export function moveKey(action: Action): string {
  return JSON.stringify(action);
}

/** Whether a hint may be asked for: the frame showing is the latest and it is your move. */
export function canHint(table: Table | null, latest: boolean): table is Table {
  return table !== null && latest && table.legal.length > 0;
}

/** The bot's move for you now, or null when it isn't your move. Only a move the view lists is ever suggested. */
export function hintOf(table: Table | null, latest: boolean): Action | null {
  if (!canHint(table, latest)) return null;
  const action = chooseAction(table);
  if (action === null) return null;
  const key = moveKey(action);
  return table.legal.some((a) => moveKey(a) === key) ? action : null;
}
