// The 3D table (R-200): Texas 42 can be played on John's 3D table page instead of the flat table, chosen in Game
// Settings. The choice is kept on this device; a game started with it opens the 3D page, which reads the house rules
// and each seat's bot kept here for it. Until 3D has been chosen once, the screens tag it as new.

import type { GameId, Options } from "../../engine/games.ts";
import type { KeyValue } from "../net/local-store.ts";
import { readKey, writeKey } from "../net/local-store.ts";

export const TABLE3D_KEY = "tx42.table3d";
/** Kept once 3D has ever been chosen: the "New" tags go away. */
export const TABLE3D_SEEN_KEY = "tx42.table3d.seen";
/** What the 3D page starts its game with: the house rules, each bot by seat, and when it was kept. */
export const LAUNCH_KEY = "qq-launch";

/** The games the 3D table plays. */
export function offers3d(game: GameId): boolean {
  return game === "t42";
}

/** A new game of this game opens the 3D table. */
export function wants3d(storage: KeyValue, game: GameId): boolean {
  return offers3d(game) && readKey(storage, TABLE3D_KEY) === "1";
}

/** Keeps the 3D choice; choosing it marks 3D as seen. */
export function set3d(storage: KeyValue, on: boolean): void {
  writeKey(storage, TABLE3D_KEY, on ? "1" : "0");
  if (on) writeKey(storage, TABLE3D_SEEN_KEY, "1");
}

/** 3D has been chosen at least once on this device. */
export function seen3d(storage: KeyValue): boolean {
  return readKey(storage, TABLE3D_SEEN_KEY) === "1";
}

/** Keeps the game for the 3D page: the house rules and the bot in each seat that has one (`null` where a person sits). */
export function keepLaunch(storage: KeyValue, options: Options, bots: readonly (string | null)[], now: number): void {
  const seats: Record<string, string> = {};
  bots.forEach((bot, seat) => {
    if (bot !== null) seats[String(seat)] = bot;
  });
  writeKey(storage, LAUNCH_KEY, JSON.stringify({ rules: options, bots: seats, at: now }));
}

/**
 * The 3D table page's address, carrying the page's version so the browser never opens a copy it kept from before an
 * update (that page goes to the network, not the offline copy, and phones keep it for minutes).
 */
export function table3dHref(label: string): string {
  return `table-3d.html?v=${encodeURIComponent(label)}`;
}
