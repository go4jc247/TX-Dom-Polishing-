// The BONES drawer, as plain data: every tile of the game's set in a triangle (a row per high end, a column per low
// end), each marked as played, in your hand, or still out. It reads only what the seat may see, so it never gives away
// a hand. Also the drawer's size: its height at a width, and the biggest drawer a room holds (layout/frame.ts gives the
// room).

import { GAMES } from "../../engine/games.ts";
import type { Tile } from "../../engine/tiles.ts";
import { high } from "../../engine/tiles.ts";
import type { Table } from "./table.ts";

export type BoneState = "played" | "yours" | "out";

export interface Bone {
  readonly tile: Tile;
  readonly state: BoneState;
}

/** A place on the screen, in CSS pixels. */
interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * What of the drawer's width, and of its height, is not tiles, with `rows` rows (and as many columns): its 2px border
 * and 8px padding each side and the 4px gaps between its rows or columns (bits.css .bones-drawer).
 */
function drawerEdges(rows: number): number {
  return 2 * (2 + 8) + (rows - 1) * 4;
}

/** The drawer's height at a width: its cells are 2:1, so its tiles take half the height they take of the width. */
export function drawerHeight(w: number, rows: number): number {
  const edges = drawerEdges(rows);
  return edges + (w - edges) / 2;
}

/**
 * The biggest drawer that fits a room, its top-right corner at the room's: as tall as the room where the room is
 * wide enough for that, or else as wide as the room (R-022).
 */
export function drawerIn(room: Rect, rows: number): Rect {
  const edges = drawerEdges(rows);
  const w = Math.min(room.w, edges + 2 * (room.h - edges));
  return { x: room.x + room.w - w, y: room.y, w, h: drawerHeight(w, rows) };
}

/** Sideways (desktops too) the drawer is this share as wide as the biggest that fits its room (R-035). */
export const SIDE_DRAWER_SHARE = 0.75;

/** The sideways drawer: SIDE_DRAWER_SHARE as wide as the biggest in the room, its top-right corner at the room's. */
export function sideDrawer(room: Rect, rows: number): Rect {
  const w = SIDE_DRAWER_SHARE * drawerIn(room, rows).w;
  return { x: room.x + room.w - w, y: room.y, w, h: drawerHeight(w, rows) };
}

/** The tiles out of play this hand: every won trick's, the trick on the table, and Texas Moon's discard once face up. */
export function playedTiles(table: Table): ReadonlySet<Tile> {
  const plays = [...table.tricks.flatMap((t) => t.plays), ...table.trick].map((p) => p.tile);
  const discard = table.game === "moon" && table.widowShown && table.widow !== null ? [table.widow] : [];
  return new Set([...plays, ...discard]);
}

/**
 * A set in the drawer's rows: row `hi` holds its tiles whose high end is hi, low end up, from the blank row to the
 * highest. Each set lists its tiles in that order (engine/tiles.ts).
 */
export function bonesRows(set: readonly Tile[]): readonly (readonly Tile[])[] {
  const rows = Math.max(...set.map(high)) + 1;
  return Array.from({ length: rows }, (_, hi) => set.filter((t) => high(t) === hi));
}

/** The game's set in its rows, each tile marked. */
export function bones(table: Table): readonly (readonly Bone[])[] {
  const played = playedTiles(table);
  const mine = new Set(table.hand);
  const stateOf = (t: Tile): BoneState => (played.has(t) ? "played" : mine.has(t) ? "yours" : "out");
  return bonesRows(GAMES[table.game].tiles).map((row) => row.map((t) => ({ tile: t, state: stateOf(t) })));
}
