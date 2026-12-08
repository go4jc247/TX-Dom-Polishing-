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
import type { Box, Geometry, Place, Point, Row } from "./layout/frame.ts";
import { atPlace, cellAt, TILE_H, TILE_W, tileInRow } from "./layout/frame.ts";
import { bounds, turnedBox } from "./layout/polygons.ts";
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
  return handOrder([...table.hand, ...played.map((p) => p.tile)], table.contract, table.arranged ?? null);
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
    rot: row.rot + (liesTurned(tile, table.contract, table.turned ?? []) ? 180 : 0),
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
  return lifted(tiles, row, { geo, slots: GAMES[table.game].handSize });
}

/** Another seat's tiles: face down, or face up once shown. */
function theirHand(table: Table, geo: Geometry, seat: Seat): Sprite[] {
  const row = atPlace(geo.rows, placeOf(seat, table));
  const shown = atSeat(table.shown, seat);
  if (shown === null) return faceDown(seat, row, atSeat(table.handCounts, seat));
  const glow = laidDown(table, seat);
  const claimed = (tile: Tile): boolean => glow && table.claimed.includes(tile);
  const tiles = shown.map((tile, i) => ({
    ...faceUp(tile, tileInRow(row, i, shown.length), row, seat, "hand"),
    glow,
    claimed: claimed(tile),
  }));
  return lifted(tiles, row, { geo, slots: GAMES[table.game].handSize });
}

/** How much larger a lay-down's claimed tiles grow than their hand's (John). */
const CLAIM_GROWTH = 1.6;

/**
 * A lay-down's claimed tiles grown together (John): side by side at the middle of their row, at least as large as your
 * own hand's tiles, and kept whole on the screen however near its edge the row lies.
 */
function lifted(tiles: readonly Sprite[], row: Row, at: { readonly geo: Geometry; readonly slots: number }): Sprite[] {
  const { geo } = at;
  const claimed = tiles.filter((t) => t.claimed === true);
  if (claimed.length === 0) return [...tiles];
  const wanted = Math.max(row.scale * CLAIM_GROWTH, atPlace(geo.rows, 0).scale);
  const rot = claimed[0]?.rot ?? row.rot;
  const most = Math.max(row.scale, Math.min(wanted, fitting(row, rot, claimed.length, geo)));
  const spots = laidOut(tiles, row, rot, { most, felt: felt(geo), slots: at.slots });
  return tiles.map((t) => {
    const spot = spots.get(t);
    if (spot === undefined) return t;
    const scale = t.claimed === true ? spot.scale : t.scale;
    return { ...t, ...onScreen(spot, t.rot, scale, geo), scale };
  });
}

/** The room between the grown tiles and the ones slid aside, in pixels. */
const ASIDE_GAP = 4;
/** How much the grown tiles' scale steps down while the row doesn't fit. */
const SHRINK_STEP = 0.05;

/**
 * The row laid out around its grown tiles (John, 2026-12-08): the claimed tiles side by side, as large as fits up to
 * `most`; the row's other tiles slid out past each end of them (those dealt before to the start, the rest to the
 * end), keeping their order and spacing, so the grown tiles cover none of them; the whole moved along the row just
 * enough to stay in the room a full hand takes there (so nothing else is covered) and on the felt. Where there isn't
 * room even at the row's own size, no tile moves (an empty map).
 */
function laidOut(
  tiles: readonly Sprite[],
  row: Row,
  rot: number,
  room: { readonly most: number; readonly felt: Box; readonly slots: number },
): Map<Sprite, Point & { scale: number }> {
  const step = Math.hypot(row.dx, row.dy);
  const unit = step === 0 ? { x: 1, y: 0 } : { x: row.dx / step, y: row.dy / step };
  const half = halfBox(rot);
  const along = Math.abs(unit.x) * half.x + Math.abs(unit.y) * half.y;
  const claimedAt = tiles.flatMap((t, i) => (t.claimed === true ? [i] : []));
  const n = claimedAt.length;
  const middle = ((claimedAt[0] ?? 0) + (claimedAt.at(-1) ?? 0)) / 2;
  const others = tiles.filter((t) => t.claimed !== true);
  const before = others.filter((t) => tiles.indexOf(t) < middle).reverse();
  const after = others.filter((t) => tiles.indexOf(t) > middle);
  const corners = [
    room.felt.x * unit.x + room.felt.y * unit.y,
    (room.felt.x + room.felt.w) * unit.x + room.felt.y * unit.y,
    room.felt.x * unit.x + (room.felt.y + room.felt.h) * unit.y,
    (room.felt.x + room.felt.w) * unit.x + (room.felt.y + room.felt.h) * unit.y,
  ];
  // the row's own lane: the room a full hand takes along it (no further, so nothing else is covered), on the felt
  const centre = row.x * unit.x + row.y * unit.y;
  const lane = ((room.slots - 1) * step) / 2 + along * row.scale;
  const [lo, hi] = [Math.max(Math.min(...corners), centre - lane), Math.min(Math.max(...corners), centre + lane)];
  const side = (count: number): number => (count === 0 ? 0 : ASIDE_GAP + 2 * along * row.scale + (count - 1) * step);
  const groupHalf = (scale: number): number => ((n - 1) * step * (scale / row.scale)) / 2 + along * scale;
  const span = (scale: number): number => 2 * groupHalf(scale) + side(before.length) + side(after.length);
  let scale = room.most;
  while (scale > row.scale && span(scale) > hi - lo) scale = Math.max(row.scale, scale - SHRINK_STEP);
  // where even the row's own size doesn't leave room to slide the others aside, everything keeps its place
  if (span(scale) > hi - lo + 0.5) return new Map();
  const g = groupHalf(scale);
  const [left, right] = [g + side(before.length), g + side(after.length)];
  const shift = clampShift(centre, left, right, lo, hi);
  const at = (d: number): Point => ({ x: row.x + unit.x * (shift + d), y: row.y + unit.y * (shift + d) });
  const spots = new Map<Sprite, Point & { scale: number }>();
  const gap = step * (scale / row.scale);
  tiles.filter((t) => t.claimed === true).forEach((t, k) => spots.set(t, { ...at((k - (n - 1) / 2) * gap), scale }));
  const out = g + ASIDE_GAP + along * row.scale;
  before.forEach((t, k) => spots.set(t, { ...at(-(out + k * step)), scale: row.scale }));
  after.forEach((t, k) => spots.set(t, { ...at(out + k * step), scale: row.scale }));
  return spots;
}

/** How far to move a span reaching `left` before and `right` after `centre` so it lies within [lo, hi], if it can. */
function clampShift(centre: number, left: number, right: number, lo: number, hi: number): number {
  if (centre - left < lo) return lo - (centre - left);
  if (centre + right > hi) return hi - (centre + right);
  return 0;
}

/** Half a tile's width and height on the screen at scale 1, turned `rot` degrees (hex seats' rows lie aslant). */
function halfBox(rot: number): Point {
  const box = bounds(turnedBox({ x: 0, y: 0 }, TILE_W, TILE_H, rot));
  return { x: box.w / 2, y: box.h / 2 };
}

/** The felt, from its top down to the foot of your hand: where a claimed tile may grow. */
function felt(geo: Geometry): Box {
  const hand = atPlace(geo.rows, 0);
  const bottom = Math.max(geo.table.y + geo.table.h, hand.y + (TILE_H * hand.scale) / 2);
  return { x: geo.table.x, y: geo.table.y, w: geo.table.w, h: bottom - geo.table.y };
}

/** The largest scale at which `n` tiles turned `rot`, side by side along `row`, fit on the felt. */
function fitting(row: Row, rot: number, n: number, geo: Geometry): number {
  const half = halfBox(rot);
  const step = { x: Math.abs(row.dx) / row.scale, y: Math.abs(row.dy) / row.scale };
  const room = felt(geo);
  return Math.min(room.w / ((n - 1) * step.x + 2 * half.x), room.h / ((n - 1) * step.y + 2 * half.y));
}

/**
 * `p` moved just enough that a tile turned `rot` at `scale` lies wholly on the felt, from its top down to the foot of
 * your hand: on the screen, and clear of the scores and the history.
 */
function onScreen(p: Point, rot: number, scale: number, geo: Geometry): Point {
  const half = halfBox(rot);
  const { x, y, w, h } = felt(geo);
  const within = (v: number, from: number, to: number): number => Math.min(Math.max(v, from), Math.max(from, to));
  return {
    x: within(p.x, x + half.x * scale, x + w - half.x * scale),
    y: within(p.y, y + half.y * scale, y + h - half.y * scale),
  };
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
