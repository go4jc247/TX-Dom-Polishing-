// The BONES drawer, as plain data: all 28 tiles in a triangle (a row per high end, a column per low end), each
// marked as played, in your hand, or still out. It reads only what the seat may see, so it never gives away a hand.
// Also the drawer's size: its height at a width, and the biggest drawer a room holds (layout.ts gives the room).

import type { Pip, Tile } from "../../engine/tiles.ts";
import { DOUBLE_SIX_PIPS, tile } from "../../engine/tiles.ts";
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
 * What of the drawer's width, and of its height, is not tiles: its 2px border and 8px padding each side and the 4px
 * gaps between its seven rows or columns (bits.css .bones-drawer).
 */
const DRAWER_EDGES = 2 * (2 + 8) + (DOUBLE_SIX_PIPS.length - 1) * 4;

/** The drawer's height at a width: its cells are 2:1, so its tiles take half the height they take of the width. */
export function drawerHeight(w: number): number {
  return DRAWER_EDGES + (w - DRAWER_EDGES) / 2;
}

/**
 * The biggest drawer that fits a room, its top-right corner at the room's: as tall as the room where the room is
 * wide enough for that, or else as wide as the room (R-022).
 */
export function drawerIn(room: Rect): Rect {
  const w = Math.min(room.w, DRAWER_EDGES + 2 * (room.h - DRAWER_EDGES));
  return { x: room.x + room.w - w, y: room.y, w, h: drawerHeight(w) };
}

/** The tiles played this hand: every won trick's and the trick on the table. */
export function playedTiles(table: Table): ReadonlySet<Tile> {
  return new Set([...table.tricks.flatMap((t) => t.plays), ...table.trick].map((p) => p.tile));
}

/** Row `hi` holds the tiles whose high end is hi, low end 0 up to hi. */
export function bones(table: Table): readonly (readonly Bone[])[] {
  const played = playedTiles(table);
  const mine = new Set(table.hand);
  const stateOf = (t: Tile): BoneState => (played.has(t) ? "played" : mine.has(t) ? "yours" : "out");
  return DOUBLE_SIX_PIPS.map((hi) =>
    DOUBLE_SIX_PIPS.filter((lo) => lo <= hi).map((lo: Pip) => {
      const t = tile(hi, lo);
      return { tile: t, state: stateOf(t) };
    }),
  );
}
