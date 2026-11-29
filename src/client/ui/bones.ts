// The BONES drawer, as plain data: all 28 tiles in a triangle (a row per high end, a column per low end), each
// marked as played, in your hand, or still out. It reads only what the seat may see, so it never gives away a hand.

import type { Pip, Tile } from "../../engine/tiles.ts";
import { PIPS, tile } from "../../engine/tiles.ts";
import type { Table } from "./table.ts";

export type BoneState = "played" | "yours" | "out";

export interface Bone {
  readonly tile: Tile;
  readonly state: BoneState;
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
  return PIPS.map((hi) =>
    PIPS.filter((lo) => lo <= hi).map((lo: Pip) => {
      const t = tile(hi, lo);
      return { tile: t, state: stateOf(t) };
    }),
  );
}
