// Where everything on the table goes for a screen size: the v13 cross (docs/OLD-LOOK.md). Your hand along the bottom,
// your partner's row along the top, the two opponents' columns at the left and right edges, centred on the play line,
// and the four played tiles round the LEAD box in the middle. Upright, the trick history and the scores sit above the
// table; sideways they move to a panel on the right. Pure geometry in CSS pixels: sprites.ts puts the tiles on it.

import type { Team } from "../../engine/seats.ts";

/** The screen's safe-area insets: what the notch, the clock and the home bar cover. */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** Seats as placed round the table, counted from you: 0 you (bottom), 1 left, 2 partner (top), 3 right. */
export type Place = 0 | 1 | 2 | 3;
export type PerPlace<T> = readonly [T, T, T, T];

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A box by its top-left corner. */
export interface Box extends Point {
  readonly w: number;
  readonly h: number;
}

/** A line of tiles: tile `i` of `n` sits at the centre plus (i - (n - 1) / 2) steps. */
export interface Row extends Point {
  readonly dx: number;
  readonly dy: number;
  /** Turn in degrees (0 upright, 90 lying flat, 180 upside down). */
  readonly rot: number;
  readonly scale: number;
}

/** The trick history: tricks in slots, one cell per seat. Upright a slot is a column, sideways a row. */
export interface History {
  readonly box: Box;
  readonly scale: number;
  readonly upright: boolean;
}

export interface Geometry {
  readonly w: number;
  readonly h: number;
  readonly menu: Box;
  readonly bones: Box;
  readonly history: History;
  readonly scores: Box;
  /** The felt, from the scores (or the top) down to your hand. */
  readonly table: Box;
  /**
   * The open middle, where a panel (bid, trump, hand end) sits: between the top of the table and your hand. It may
   * cover the other seats' tiles and tags and the trump marker, never your hand, the buttons, the scores or the history.
   */
  readonly open: Box;
  readonly rows: PerPlace<Row>;
  /** Played tiles' centres; they lie flat at `played` scale. */
  readonly spots: PerPlace<Point>;
  readonly played: number;
  readonly tags: PerPlace<Point>;
  /** The widest each seat's tag may be. */
  readonly tagWidths: PerPlace<number>;
  readonly lead: Box;
  readonly trump: Box;
}

/** A tile at scale 1, upright. */
export const TILE_W = 56;
export const TILE_H = 112;
/** Tiles in a row are this many tile widths apart. */
export const PITCH = 1.08;
export const TAG_H = 22;
const SIDE_TAG = 44;
const WIDE_TAG = 140;
const GAP = 6;
const BUTTON_H = 40;
const SCORES_H = 44;
const HISTORY_PAD = 4;
const TRUMP_W = 34;
const TRUMP_H = 48;
const MAX_OPPONENT = 0.9;
const MIN_OPPONENT = 0.15;
/** Tricks in a hand: slots in the history, and tiles in a row. */
const SLOTS = 7;
/** Team 2's slots sit this many slots further along, apart from team 1's. */
const TEAM_GAP = 0.25;

/** How long a full row of seven tiles is, end to end, at a scale. */
function rowLength(scale: number): number {
  return ((SLOTS - 1) * PITCH + 1) * TILE_W * scale;
}

/** Tile `i` of `n` in a row. */
export function tileInRow(row: Row, i: number, n: number): Point {
  const k = i - (n - 1) / 2;
  return { x: row.x + k * row.dx, y: row.y + k * row.dy };
}

/**
 * The centre of one cell of the trick history: the `k`th trick (from 0) a team took, the tile the seat at `place`
 * played in it. Team 1's tricks fill slots from the start (left, or top), team 2's from the end; the cells of a slot go
 * in place order.
 */
export function historyCell(history: History, team: Team, k: number, place: Place): Point {
  const { box, scale, upright } = history;
  const unit = TILE_W * scale;
  const slot = team === 0 ? k : SLOTS - 1 - k + TEAM_GAP;
  const size = upright ? 2 * unit : unit;
  const along = HISTORY_PAD + Math.floor(slot) * (size + 1) + (slot % 1) * size;
  return upright
    ? { x: box.x + along + unit, y: box.y + HISTORY_PAD + place * (unit + 1) + unit / 2 }
    : { x: box.x + HISTORY_PAD + place * (2 * unit + 1) + unit, y: box.y + along + unit / 2 };
}

export function layout(w: number, h: number, insets: Insets): Geometry {
  const margin = Math.max(6, Math.round(0.02 * Math.min(w, h)));
  const safe: Box = {
    x: insets.left,
    y: insets.top,
    w: w - insets.left - insets.right,
    h: h - insets.top - insets.bottom,
  };
  const top = safe.y + BUTTON_H + 2;
  const sideways = w > h;
  const panelW = sideways ? Math.min(340, Math.max(200, Math.round(0.32 * safe.w))) : 0;
  const area: Box = { ...safe, w: safe.w - panelW };
  const history = sideways ? sideHistory(safe, panelW, top, margin) : topHistory(safe, top, margin);
  const scoresY = history.box.y + history.box.h + 4;
  const scores: Box = sideways
    ? { x: history.box.x, y: scoresY, w: history.box.w, h: SCORES_H }
    : { x: safe.x + margin, y: scoresY, w: safe.w - 2 * margin, h: SCORES_H };
  const menu: Box = { x: safe.x + margin, y: safe.y, w: 96, h: BUTTON_H };
  const tableTop = sideways ? safe.y + margin : scores.y + scores.h + margin;
  return {
    w,
    h,
    menu,
    bones: { x: safe.x + safe.w - margin - 104, y: safe.y, w: 104, h: BUTTON_H },
    history,
    scores,
    ...fitCross(area, tableTop, margin, sideways ? menu : null),
  };
}

/** Upright: a box across the top, seven slots (columns) of four flat tiles, team 2's filled from the right. */
function topHistory(safe: Box, top: number, margin: number): History {
  const w = safe.w - 2 * margin;
  const unit = (w - 2 * HISTORY_PAD - (SLOTS - 1)) / (2 * (SLOTS + TEAM_GAP));
  return {
    box: { x: safe.x + margin, y: top, w, h: 4 * unit + 3 + 2 * HISTORY_PAD },
    scale: unit / TILE_W,
    upright: true,
  };
}

/** Sideways: the box turned a quarter, in a panel on the right: seven slots (rows) of four flat tiles. */
function sideHistory(safe: Box, panelW: number, top: number, margin: number): History {
  const room = safe.y + safe.h - margin - top - SCORES_H - 4 - 2 * HISTORY_PAD - (SLOTS - 1);
  const unit = Math.min((panelW - margin - 2 * HISTORY_PAD - 3) / 8, room / (SLOTS + TEAM_GAP));
  const w = 8 * unit + 3 + 2 * HISTORY_PAD;
  const box: Box = {
    x: safe.x + safe.w - margin - w,
    y: top,
    w,
    h: unit * (SLOTS + TEAM_GAP) + SLOTS - 1 + 2 * HISTORY_PAD,
  };
  return { box, scale: unit / TILE_W, upright: false };
}

/** The sizes the cross is built from, for an opponent scale. */
interface Sizes {
  readonly scale: number;
  readonly leadW: number;
  readonly leadH: number;
  /** The played tile's centre, from the LEAD box's centre: up/down, and left/right. */
  readonly across: number;
  readonly beside: number;
  /** An opponent's full row of tiles, end to end. */
  readonly row: number;
}

function sizes(scale: number): Sizes {
  const leadW = Math.max(40, 71 * scale + 4);
  const leadH = 1.4 * leadW;
  return {
    scale,
    leadW,
    leadH,
    across: leadH / 2 + 8 + (TILE_W / 2) * scale,
    beside: leadW / 2 + 4 + (TILE_H / 2) * scale,
    row: rowLength(scale),
  };
}

/** Your hand: as big as fits the width and 22% of the height (at most 1.6), its centre above the bottom margin. */
function handRow(area: Box, margin: number): Row {
  const scale = Math.min((area.w - 2 * margin) / rowLength(1), (0.22 * area.h) / TILE_H, 1.6);
  const y = area.y + area.h - (margin + 4) - (TILE_H / 2) * scale;
  return { x: area.x + area.w / 2, y, dx: PITCH * TILE_W * scale, dy: 0, rot: 0, scale };
}

/** What the cross is fitted into: the table from `top` down to your hand, round the boxes already placed. */
interface Room {
  readonly area: Box;
  readonly top: number;
  readonly handTop: number;
  readonly margin: number;
  /** Boxes no part of the cross may come near: the trump marker, and sideways the menu. */
  readonly blockers: readonly Box[];
}

/** The cross at one opponent scale. */
interface Cross {
  readonly size: Sizes;
  readonly playY: number;
  readonly rowBottom: number;
  readonly columns: readonly [Box, Box];
  readonly partner: Box;
  readonly lead: Box;
  readonly spots: PerPlace<Point>;
  readonly tags: PerPlace<Point>;
  readonly tagWidths: PerPlace<number>;
}

function build(size: Sizes, room: Room): Cross {
  const { area, top, margin } = room;
  const cx = area.x + area.w / 2;
  const rowBottom = top + TILE_H * size.scale;
  const playY = (rowBottom + room.handTop) / 2;
  const columnW = TILE_H * size.scale;
  const columnY = playY - size.row / 2;
  const columns: [Box, Box] = [
    { x: area.x + margin, y: columnY, w: columnW, h: size.row },
    { x: area.x + area.w - margin - columnW, y: columnY, w: columnW, h: size.row },
  ];
  const spots: PerPlace<Point> = [
    { x: cx, y: playY + size.across },
    { x: cx - size.beside, y: playY },
    { x: cx, y: playY - size.across },
    { x: cx + size.beside, y: playY },
  ];
  const leftInner = columns[0].x + columnW;
  const spotLeft = spots[1].x - columnW / 2;
  const sideTagX = (leftInner + spotLeft) / 2;
  const sideTagW = spotLeft - leftInner - 2 * GAP;
  const flat = (TILE_W / 2) * size.scale;
  return {
    size,
    playY,
    rowBottom,
    columns,
    partner: { x: cx - size.row / 2, y: top, w: size.row, h: columnW },
    lead: { x: cx - size.leadW / 2, y: playY - size.leadH / 2, w: size.leadW, h: size.leadH },
    spots,
    tags: [
      { x: cx, y: (spots[0].y + flat + room.handTop) / 2 },
      { x: sideTagX, y: playY },
      { x: cx, y: (spots[2].y - flat + rowBottom) / 2 },
      { x: 2 * cx - sideTagX, y: playY },
    ],
    tagWidths: [WIDE_TAG, sideTagW, WIDE_TAG, sideTagW],
  };
}

/** Whether two boxes come closer than the gap. */
function near(a: Box, b: Box): boolean {
  return a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;
}

function tagBoxes(cross: Cross): Box[] {
  return cross.tags.map((t, i) => {
    const w = cross.tagWidths[i] ?? 0;
    return { x: t.x - w / 2, y: t.y - TAG_H / 2, w, h: TAG_H };
  });
}

/** A played tile, lying flat. */
function playedBoxes(cross: Cross): Box[] {
  const w = TILE_H * cross.size.scale;
  const h = TILE_W * cross.size.scale;
  return cross.spots.map((p) => ({ x: p.x - w / 2, y: p.y - h / 2, w, h }));
}

/**
 * Whether the cross fits: room for every tag, the columns between the top and your hand and clear of the partner's row
 * and the wide tags, and no part of the cross near a blocker.
 */
function fits(cross: Cross, room: Room): boolean {
  const { size, columns } = cross;
  const acrossRoom = cross.playY - size.across - (TILE_W / 2) * size.scale - cross.rowBottom;
  const tags = tagBoxes(cross);
  const wideTags = [tags[0], tags[2]].filter((t) => t !== undefined);
  const parts = [...columns, cross.partner, cross.lead, ...playedBoxes(cross), ...tags];
  return (
    (cross.tagWidths[1] ?? 0) >= SIDE_TAG &&
    acrossRoom >= TAG_H + 2 * GAP &&
    columns[0].y >= room.top &&
    columns[0].y + columns[0].h <= room.handTop - GAP &&
    !columns.some((column) => near(column, cross.partner) || wideTags.some((t) => near(column, t))) &&
    !parts.some((part) => room.blockers.some((b) => near(part, b)))
  );
}

/**
 * The biggest cross that fits, its opponent scale to a hundredth. When even the smallest scale does not fit, it is
 * used anyway: the screen is too small for the table, and a cramped cross beats none.
 */
function biggest(room: Room): Cross {
  const at = (s: number): Cross => build(sizes(s), room);
  let low = MIN_OPPONENT;
  let high = MAX_OPPONENT;
  if (fits(at(high), room)) return at(high);
  while (high - low > 0.005) {
    const mid = (low + high) / 2;
    if (fits(at(mid), room)) low = mid;
    else high = mid;
  }
  return at(low);
}

/**
 * Where the trump marker may go: the table's top-left corner, under the menu; sideways also the bottom-left corner,
 * beside your hand, when the hand leaves room for it.
 */
function trumpSpots(area: Box, hand: Row, margin: number, below: number, sideways: boolean): Box[] {
  const topLeft: Box = { x: area.x + margin, y: below, w: TRUMP_W, h: TRUMP_H };
  const bottomLeft: Box = { x: area.x + margin, y: area.y + area.h - margin - TRUMP_H, w: TRUMP_W, h: TRUMP_H };
  const handLeft = hand.x - rowLength(hand.scale) / 2;
  return sideways && handLeft >= bottomLeft.x + TRUMP_W + GAP ? [topLeft, bottomLeft] : [topLeft];
}

type CrossPart = Omit<Geometry, "w" | "h" | "menu" | "bones" | "history" | "scores">;

/**
 * The cross, for the trump spot that lets it be biggest (the first spot on a tie). Upright (no menu on the table) it
 * hangs below the scores; sideways the menu is on the table, the partner's row rises to the top beside it, and nothing
 * comes near it.
 */
function fitCross(area: Box, top: number, margin: number, menu: Box | null): CrossPart {
  const hand = handRow(area, margin);
  const handTop = hand.y - (TILE_H / 2) * hand.scale;
  const below = menu === null ? top : menu.y + menu.h + GAP;
  const options = trumpSpots(area, hand, margin, below, menu !== null).map((trump) => {
    const blockers = menu === null ? [trump] : [menu, trump];
    return { trump, cross: biggest({ area, top, handTop, margin, blockers }) };
  });
  const { cross, trump } = options.reduce((a, b) => (b.cross.size.scale > a.cross.size.scale ? b : a));
  const { size, columns } = cross;
  const step = PITCH * TILE_W * size.scale;
  const openTop = Math.max(top, below);
  return {
    table: { x: area.x, y: top, w: area.w, h: handTop - top },
    open: { x: area.x + margin, y: openTop, w: area.w - 2 * margin, h: handTop - margin - openTop },
    rows: [
      hand,
      { x: columns[0].x + columns[0].w / 2, y: cross.playY, dx: 0, dy: step, rot: 270, scale: size.scale },
      { x: area.x + area.w / 2, y: top + (TILE_H / 2) * size.scale, dx: -step, dy: 0, rot: 180, scale: size.scale },
      { x: columns[1].x + columns[1].w / 2, y: cross.playY, dx: 0, dy: -step, rot: 90, scale: size.scale },
    ],
    spots: cross.spots,
    played: size.scale,
    tags: cross.tags,
    tagWidths: cross.tagWidths,
    lead: cross.lead,
    trump,
  };
}
