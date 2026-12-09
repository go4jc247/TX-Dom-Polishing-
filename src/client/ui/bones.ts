// The BONES drawer, as plain data: every tile of the game's set in John's triangle (the doubles across the top, each
// suit an L under its double in trump order, R-061), each marked as played, in your hand, or still out, and as trump.
// It reads only what the seat may see, so it never gives away a hand. Also the drawer's size: its height at a width,
// and the biggest drawer a room holds (layout/frame.ts gives the room).

import { isTrump } from "../../engine/core/contract.ts";
import { GAMES } from "../../engine/games.ts";
import type { Tile } from "../../engine/tiles.ts";
import { high, low } from "../../engine/tiles.ts";
import type { Table } from "./table.ts";

export type BoneState = "played" | "yours" | "out";

export interface Bone {
  readonly tile: Tile;
  readonly state: BoneState;
  /** Trump in the hand being played: drawn with the trump mark, which the Highlight trumps setting hides (R-024). */
  readonly trump: boolean;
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

/**
 * Sideways over Tennessee 51's side block (John, 2026-12-09): the drawer covers the whole block, scores, history and
 * the BONES and sound buttons, with an ✕ outside its top-left corner to close it; its tiles stand (cells 1:2), in John's order (bonePlace), each
 * cell as big as the block lets it. The cell's width.
 */
export function standingCell(box: Rect, rows: number): number {
  const edges = drawerEdges(rows);
  return Math.max(0, Math.min((box.w - edges) / rows, (box.h - edges) / (2 * rows)));
}

/** The tiles out of play this hand: every won trick's, the trick on the table, and Texas Moon's discard once face up. */
export function playedTiles(table: Table): ReadonlySet<Tile> {
  const plays = [...table.tricks.flatMap((t) => t.plays), ...table.trick].map((p) => p.tile);
  const discard = table.game === "moon" && table.widowShown && table.widow !== null ? [table.widow] : [];
  return new Set([...plays, ...discard]);
}

/**
 * Where a tile lies in the drawer, as in John's game (R-061): the doubles across the top row, highest first, and each
 * tile in the column under the double of its low end (so `top - low`). Below the doubles, row r holds the tiles of
 * the suit top + 1 - r under its own double, highest first, starting one column right of that double. So a suit reads
 * in trump order as an L: its double, down its column through the tiles with a higher other end, then right along its
 * row through those with a lower one. `top` is the set's highest pip.
 */
export function bonePlace(t: Tile, top: number): { readonly row: number; readonly col: number } {
  return { row: high(t) === low(t) ? 0 : top + 1 - high(t), col: top - low(t) };
}

/** A set in the drawer's rows (bonePlace), each row left to right. */
export function bonesRows(set: readonly Tile[]): readonly (readonly Tile[])[] {
  const top = Math.max(...set.map(high));
  const placed = set.map((t) => ({ t, ...bonePlace(t, top) }));
  return Array.from({ length: top + 1 }, (_, row) =>
    placed
      .filter((p) => p.row === row)
      .sort((a, b) => a.col - b.col)
      .map((p) => p.t),
  );
}

/** The game's set in its rows, each tile marked, and marked trump once trump is named (R-061). */
export function bones(table: Table): readonly (readonly Bone[])[] {
  const played = playedTiles(table);
  const mine = new Set(table.hand);
  const stateOf = (t: Tile): BoneState => (played.has(t) ? "played" : mine.has(t) ? "yours" : "out");
  const contract = table.contract;
  return bonesRows(GAMES[table.game].tiles).map((row) =>
    row.map((t) => ({ tile: t, state: stateOf(t), trump: contract !== null && isTrump(t, contract) })),
  );
}
