// The set alert (John, 2026-12-14): in Texas Moon, the trick that sets the bidder is marked so everyone sees it. The
// tile that took it grows and jiggles in the middle, words above it say who is set, and the play pauses a moment:
// good news when another player is set, bad when it is you. Only Texas Moon for now (John).

import type { Seat } from "../../engine/seats.ts";
import type { Tile } from "../../engine/tiles.ts";
import { MOON_HAND_SIZE } from "../../engine/moon/state.ts";
import type { Table } from "./table.ts";

/** How much longer the trick that sets the bidder stays on the table, in milliseconds at the usual pace. */
export const SET_MS = 1500;

export interface SetAlert {
  /** The bidder who is set. */
  readonly bidder: Seat;
  /** Who took the trick that set the bid, and with which tile. */
  readonly by: Seat;
  readonly tile: Tile;
  /** You are the bidder: bad news; else good. */
  readonly yours: boolean;
}

/** The alert when `after`, the table just after a trick was taken, shows that trick set the bidder; else null. */
export function setAlertOf(after: Table): SetAlert | null {
  if (after.game !== "moon" || after.high === null || after.high.bid === null) return null;
  const trick = after.tricks.at(-1);
  const bidder = after.high.seat;
  if (trick === undefined || trick.winner === bidder) return null;
  const lost = after.tricks.filter((t) => t.winner !== bidder).length;
  // Set by this trick: one more lost than the bid can spare.
  if (lost !== MOON_HAND_SIZE - after.high.bid.tricks + 1) return null;
  const tile = trick.plays.find((p) => p.seat === trick.winner)?.tile;
  if (tile === undefined) return null;
  return { bidder, by: trick.winner, tile, yours: bidder === after.seat };
}

/** The alert's words: "You're set" for you, else the bidder's name and "is set!". */
export function setWords(alert: SetAlert, bidderName: string): string {
  return alert.yours ? "You're set" : `${bidderName} is set!`;
}
