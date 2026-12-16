// Every tile on the table, as a sprite with a key that stays the same while the tile moves: your tiles and every tile
// shown face up are keyed by the tile itself, so a tile played from your hand slides to its spot and then to the trick
// history as one sprite. Tiles not yet seen are keyed by seat and position ("h2-4"); when one of them turns into a seen
// tile (played, or shown at a hand's end), `from` names the seat it came out of, so the stage can turn one of that
// seat's hidden tiles it loses into the seen one instead of making a new one appear.

import type { Seat } from "../../engine/seats.ts";
import { atSeat, seatAt, seatsOf } from "../../engine/seats.ts";
import { GAMES } from "../../engine/games.ts";
import type { Tile } from "../../engine/tiles.ts";
import { handOrder, liesTurned } from "./hand-order.ts";
import { historySlots } from "./history.ts";
import type { Geometry, Place, Point, Row } from "./layout/frame.ts";
import { atPlace, cellAt, tileInRow } from "./layout/frame.ts";
import type { Table } from "./table.ts";

export interface Sprite extends Point {
  readonly key: string;
  /** Turn in degrees (0 upright, 90 lying flat). */
  readonly rot: number;
  readonly scale: number;
  /** The tile shown face up, or null for its back. */
  readonly face: Tile | null;
  /** A tile in your hand you can't play now. */
  readonly dim: boolean;
  /** A hand laid down. */
  readonly glow: boolean;
  /** A tile a lay-down rests on (John): it flips, grows and shakes. */
  readonly claimed?: boolean;
  /** The seat a face-up tile came from: whose hand it was in. */
  readonly from: Seat | null;
  /** Where it lies, which says what kind of move takes it there (routes.ts). */
  readonly area: Area;
}

/**
 * Where a tile lies: in a hand (face down or up), in the trick being played, in the trick history, in Texas Moon's
 * widow spot, or on the pile a deal gathers to and deals from (the pile is the stage's: no sprite lies there).
 */
export type Area = "hand" | "trick" | "history" | "widow" | "pile";

/** Texas Moon's widow while face down to this seat: one tile, the same one all hand, whatever it is. */
export const WIDOW_KEY = "widow";

/** How a tile lies: its turn and its size. */
type Lie = Pick<Sprite, "rot" | "scale">;

const FLAT = 90;

/** Where a seat sits on your screen: how many seats to your left, round the game's table. */
export function placeOf(seat: Seat, table: Pick<Table, "seat" | "game">): Place {
  return seatAt(GAMES[table.game].seatRing, seat - table.seat);
}

/** All the tiles on the table, the trick history first and the trick being played last, so it lies on top. */
export function sprites(table: Table, geo: Geometry): Sprite[] {
  return [
    ...history(table, geo),
    ...widow(table, geo),
    ...seatsOf(GAMES[table.game].seatRing).flatMap((seat) =>
      seat === table.seat ? yourHand(table, geo) : theirHand(table, geo, seat),
    ),
    ...table.trick.map(({ seat, tile }) =>
      faceUp(tile, atPlace(geo.spots, placeOf(seat, table)), { rot: FLAT, scale: geo.played }, seat, "trick"),
    ),
  ];
}

function faceUp(tile: Tile, p: Point, lie: Lie, from: Seat, area: Area): Sprite {
  return { key: tile, x: p.x, y: p.y, rot: lie.rot, scale: lie.scale, face: tile, dim: false, glow: false, from, area };
}

function faceDown(seat: Seat, row: Row, n: number): Sprite[] {
  return Array.from({ length: n }, (_, i) => ({
    key: `h${seat}-${i}`,
    ...tileInRow(row, i, n),
    rot: row.rot,
    scale: row.scale,
    face: null,
    dim: false,
    glow: false,
    from: null,
    area: "hand",
  }));
}

/** The seat that laid its hand down, while that is shown. */
function laidDown(table: Table, seat: Seat): boolean {
  if (table.result !== null) return table.result.laidDown === seat;
  return table.shown[seat] !== null;
}

/**
 * The tiles you were dealt this hand (your hand plus the tiles you have played), in the order they lie in
 * (hand-order.ts): sorted, or as you arranged them.
 */
export function yourOrder(table: Table): Tile[] {
  const played = [...table.tricks.flatMap((t) => t.plays), ...table.trick].filter((p) => p.seat === table.seat);
  const dealt = [...table.hand, ...played.map((p) => p.tile)];
  return handOrder(dealt, table.contract, table.arranged ?? null, table.tried ?? null);
}

/**
 * Your hand, each tile in its place in your order, so a tile never moves when another is played, and turned end for
 * end when it lies with its low end on top (hand-order.ts liesTurned).
 */
function yourHand(table: Table, geo: Geometry): Sprite[] {
  const row = atPlace(geo.rows, 0);
  const me = table.seat;
  if (table.hand.length === 0) return faceDown(me, row, atSeat(table.handCounts, me));
  const dealt = yourOrder(table);
  const playable = new Set(table.legal.flatMap((a) => (a.type === "play" ? [a.tile] : [])));
  const glow = laidDown(table, me);
  const lie = (tile: Tile): Lie => ({
    rot: row.rot + (liesTurned(tile, table.contract ?? table.tried ?? null, table.turned ?? []) ? 180 : 0),
    scale: row.scale,
  });
  const tiles = dealt.flatMap((tile, i): Sprite[] =>
    table.hand.includes(tile)
      ? [
          {
            ...faceUp(tile, tileInRow(row, i, dealt.length), lie(tile), me, "hand"),
            dim: playable.size > 0 && !playable.has(tile),
            glow,
            claimed: glow && table.claimed.includes(tile),
          },
        ]
      : [],
  );
  return tiles;
}

/** Another seat's tiles: face down, or face up once shown. */
function theirHand(table: Table, geo: Geometry, seat: Seat): Sprite[] {
  const shown = atSeat(table.shown, seat);
  // Shown, a row partly off the screen comes into view (Tennessee 51's partner, sideways).
  const row = atPlace(shown === null ? geo.rows : geo.shownRows, placeOf(seat, table));
  if (shown === null) return faceDown(seat, row, atSeat(table.handCounts, seat));
  const glow = laidDown(table, seat);
  const claimed = (tile: Tile): boolean => glow && table.claimed.includes(tile);
  const tiles = shown.map((tile, i) => ({
    ...faceUp(tile, tileInRow(row, i, shown.length), row, seat, "hand"),
    glow,
    claimed: claimed(tile),
  }));
  return tiles;
}

/** The tricks taken, each in its slot of the history (history.ts), one cell per seat, turned as the history says. */
function history(table: Table, geo: Geometry): Sprite[] {
  const slots = historySlots(table, geo.history);
  return table.tricks.flatMap((trick, i) =>
    trick.plays.map(({ seat, tile }) => {
      const cell = cellAt(geo.history, slots[i] ?? 0, placeOf(seat, table));
      return faceUp(tile, cell, geo.history, seat, "history");
    }),
  );
}

/**
 * Texas Moon's widow, lying flat in its spot: face up once this seat may see it (the bid winner while choosing, then
 * everyone), else face down. It came out of no seat's hand.
 */
function widow(table: Table, geo: Geometry): Sprite[] {
  if (table.game !== "moon" || geo.widow === null) return [];
  const lie = { rot: FLAT, scale: geo.played };
  const at = geo.widow.tile;
  const tile = table.widow;
  const sprite: Sprite = {
    key: tile ?? WIDOW_KEY,
    ...at,
    ...lie,
    face: tile,
    dim: false,
    glow: false,
    from: null,
    area: "widow",
  };
  return [sprite];
}
