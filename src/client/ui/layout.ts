// Where everything on the table goes for a screen size: the v13 cross (docs/OLD-LOOK.md). Your hand along the bottom,
// your partner's row along the top, the two opponents' columns at the left and right edges, centred on the play line,
// and the four played tiles round the LEAD box in the middle. Upright, the trick history and the scores sit above the
// table; sideways they move to a panel on the right. Pure geometry in CSS pixels: sprites.ts puts the tiles on it.

import type { Team } from "../../engine/seats.ts";
import { drawerHeight, drawerIn } from "./bones.ts";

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

/**
 * The trick history: tricks in slots, one cell per seat. Upright the slots run across the screen (a slot is a column);
 * sideways they run down it (a slot is a row).
 */
export interface History {
  readonly box: Box;
  readonly scale: number;
  readonly across: boolean;
  /** The tiles' turn: 90 lying flat, 0 standing. */
  readonly rot: number;
}

/** A seat's name tag: sized to its name, between `minW` and `maxW`, growing from its anchor point toward `align`. */
export interface TagSpot extends Point {
  readonly minW: number;
  readonly maxW: number;
  /** Which part of the tag sits at the point: its left end, its middle or its right end. */
  readonly align: "start" | "middle" | "end";
}

export interface Geometry {
  readonly w: number;
  readonly h: number;
  /** Wider than tall: the history and the scores sit in a panel on the right, and the score boxes stack (B7). */
  readonly sideways: boolean;
  readonly menu: Box;
  readonly bones: Box;
  /**
   * The BONES drawer: over the history upright; sideways, from under the BONES button down to the bottom margin,
   * reaching left over the table (R-022). The page sets its width; its height follows (drawerHeight).
   */
  readonly drawer: Box;
  readonly history: History;
  readonly scores: Box;
  /** The felt, from the scores (or the top) down to your hand. */
  readonly table: Box;
  /**
   * The open middle, where a panel (bid, trump, hand end) sits: between the top of the table and your hand. It may
   * cover the other seats' tiles and tags and the trump marker, never your hand, the buttons, the scores or the history.
   */
  readonly open: Box;
  /**
   * The bids lying at the played spots while bidding (hud-view.ts draws them). A side seat's is no wider than the tile
   * that lies there, so it stays clear of the seat's tag.
   */
  readonly labels: PerPlace<Box>;
  /**
   * Where the bid card may go: the parts of the open middle above, below, left and right of the bid labels, so the
   * card never covers a bid (D3). Parts with no room are left out.
   */
  readonly bidRooms: readonly Box[];
  readonly rows: PerPlace<Row>;
  /** Played tiles' centres; they lie flat at `played` scale. */
  readonly spots: PerPlace<Point>;
  readonly played: number;
  readonly tags: PerPlace<TagSpot>;
  readonly lead: Box;
  /** The trump marker; it grows with the LEAD box. */
  readonly trump: Box;
  /** The trump marker's size against a phone's, for its writing. */
  readonly trumpScale: number;
}

/** A tile at scale 1, upright. */
export const TILE_W = 56;
export const TILE_H = 112;
/** Tiles in a row are this many tile widths apart. */
export const PITCH = 1.08;
export const TAG_H = 22;
const LABEL_W = 80;
const SIDE_TAG = 44;
const WIDE_TAG = 140;
const TAG_MIN = 56;
const GAP = 6;
const BUTTON_H = 40;
/** Upright, the buttons sit this far under the top safe area, so iOS's blur under the clock clears them (I6). */
const CLOCK_ROOM = 16;
const SCORES_H = 44;
/** Sideways a score box holds its name and points on one line and its marks under them (B7). */
const SCORES_TALL = 62;
const HISTORY_PAD = 4;
/**
 * The trump marker at its smallest, when the LEAD box is at its smallest: a square as wide as the marker (John's is
 * 34px, R-009) with its TRUMP caption under it.
 */
const TRUMP_W = 34;
const TRUMP_H = 48;
const LEAD_MIN = 40;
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
  const { box, across } = history;
  const cell = cellSize(history);
  const slot = team === 0 ? k : SLOTS - 1 - k + TEAM_GAP;
  const size = across ? cell.w : cell.h;
  const along = HISTORY_PAD + Math.floor(slot) * (size + 1) + (slot % 1) * size;
  return across
    ? { x: box.x + along + cell.w / 2, y: box.y + HISTORY_PAD + place * (cell.h + 1) + cell.h / 2 }
    : { x: box.x + HISTORY_PAD + place * (cell.w + 1) + cell.w / 2, y: box.y + along + cell.h / 2 };
}

/** The box one tile of the history covers, lying flat or standing. */
function cellSize(history: Pick<History, "scale" | "rot">): { readonly w: number; readonly h: number } {
  const unit = TILE_W * history.scale;
  return history.rot === 0 ? { w: unit, h: 2 * unit } : { w: 2 * unit, h: unit };
}

export function layout(w: number, h: number, insets: Insets): Geometry {
  const margin = Math.max(6, Math.round(0.02 * Math.min(w, h)));
  const safe: Box = {
    x: insets.left,
    y: insets.top,
    w: w - insets.left - insets.right,
    h: h - insets.top - insets.bottom,
  };
  const sideways = w > h;
  const buttonsY = sideways ? safe.y : safe.y + CLOCK_ROOM;
  const top = buttonsY + BUTTON_H + 2;
  const panelW = sideways ? Math.min(340, Math.max(200, Math.round(0.32 * safe.w))) : 0;
  const area: Box = { ...safe, w: safe.w - panelW };
  const scoresH = sideways ? SCORES_TALL : SCORES_H;
  // What sits above the table: across the top upright; sideways, the panel on the right, from its left edge to the
  // margin. Its height is all that is left for the history once the scores are under it.
  const column: Box = sideways
    ? { x: area.x + area.w, y: top, w: panelW - margin, h: safe.y + safe.h - margin - top - scoresH - 4 }
    : { x: safe.x + margin, y: top, w: safe.w - 2 * margin, h: 0 };
  const history = sideways ? sideHistory(column) : topHistory(column);
  const scores: Box = { x: column.x, y: history.box.y + history.box.h + 4, w: column.w, h: scoresH };
  const menu: Box = { x: safe.x + margin, y: buttonsY, w: 96, h: BUTTON_H };
  const tableTop = sideways ? safe.y + margin : scores.y + scores.h + margin;
  const bones: Box = { x: safe.x + safe.w - margin - 104, y: buttonsY, w: 104, h: BUTTON_H };
  // Sideways the drawer may take from under the BONES button to the bottom margin, and left to the left margin (R-022).
  const room: Box = { x: menu.x, y: top, w: bones.x + bones.w - menu.x, h: safe.y + safe.h - margin - top };
  return {
    w,
    h,
    sideways,
    menu,
    bones,
    drawer: sideways ? drawerIn(room) : { ...column, h: drawerHeight(column.w) },
    history,
    scores,
    ...fitCross(area, tableTop, margin, sideways ? menu : null),
  };
}

/** Upright: a box across the top, seven slots (columns) of four flat tiles, team 2's filled from the right. */
function topHistory(column: Box): History {
  const unit = (column.w - 2 * HISTORY_PAD - (SLOTS - 1)) / (2 * (SLOTS + TEAM_GAP));
  return {
    box: { x: column.x, y: column.y, w: column.w, h: 4 * unit + 3 + 2 * HISTORY_PAD },
    scale: unit / TILE_W,
    across: true,
    rot: 90,
  };
}

/**
 * Sideways: the box turned a quarter, in the panel on the right: seven slots (rows) of four tiles, team 2's filled
 * from the bottom. Turned with the box, the tiles stand, as your hand does; where the panel is too short for that
 * (a phone on its side) they lie flat, which keeps them bigger (R-015). Never bigger than the other seats' tiles.
 */
function sideHistory(column: Box): History {
  const fit = (rot: number): History => {
    const per = cellSize({ scale: 1 / TILE_W, rot });
    const wide = (column.w - 2 * HISTORY_PAD - 3) / (4 * per.w);
    const tall = (column.h - 2 * HISTORY_PAD - (SLOTS - 1)) / ((SLOTS + TEAM_GAP) * per.h);
    const unit = Math.min(wide, tall, MAX_OPPONENT * TILE_W);
    const cell = cellSize({ scale: unit / TILE_W, rot });
    const w = 4 * cell.w + 3 + 2 * HISTORY_PAD;
    const h = (SLOTS + TEAM_GAP) * cell.h + SLOTS - 1 + 2 * HISTORY_PAD;
    return { box: { x: column.x + (column.w - w) / 2, y: column.y, w, h }, scale: unit / TILE_W, across: false, rot };
  };
  const standing = fit(0);
  const flat = fit(90);
  return standing.scale >= flat.scale ? standing : flat;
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

/** The trump marker at a cross's size, in one of the corners it may go to. */
type Corner = (size: Sizes) => Box;

/** What the cross is fitted into: the table from `top` down to your hand, round the boxes already placed. */
interface Room {
  readonly area: Box;
  readonly top: number;
  readonly handTop: number;
  readonly margin: number;
  /** Your full hand of seven, which the trump marker may not come near. */
  readonly hand: Box;
  readonly trump: Corner;
  /** Boxes no part of the cross may come near: sideways the menu. */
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
  readonly tags: PerPlace<TagSpot>;
}

/** A tag's box at width `w` (its widest unless given), from its anchor point. */
export function tagBox(tag: TagSpot, w = tag.maxW): Box {
  const left = { start: tag.x, middle: tag.x - w / 2, end: tag.x - w }[tag.align];
  return { x: left, y: tag.y - TAG_H / 2, w, h: TAG_H };
}

/** A tag that may be `maxW` wide, at least TAG_MIN (or all of `maxW` when that is less). */
function tagSpot(x: number, y: number, maxW: number, align: TagSpot["align"]): TagSpot {
  return { x, y, minW: Math.min(TAG_MIN, maxW), maxW, align };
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
  // A side seat's tag sits beside its column, between it and the seat's played tile.
  const leftInner = columns[0].x + columnW;
  const spotLeft = spots[1].x - columnW / 2;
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
      tagSpot(cx, (spots[0].y + flat + room.handTop) / 2, WIDE_TAG, "middle"),
      tagSpot(leftInner + GAP, playY, sideTagW, "start"),
      tagSpot(cx, (spots[2].y - flat + rowBottom) / 2, WIDE_TAG, "middle"),
      tagSpot(2 * cx - leftInner - GAP, playY, sideTagW, "end"),
    ],
  };
}

/** Whether two boxes come closer than the gap. */
function near(a: Box, b: Box): boolean {
  return a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;
}

/** A played tile, lying flat. */
function playedBoxes(cross: Cross): Box[] {
  const w = TILE_H * cross.size.scale;
  const h = TILE_W * cross.size.scale;
  return cross.spots.map((p) => ({ x: p.x - w / 2, y: p.y - h / 2, w, h }));
}

/**
 * Whether the cross fits: room for every tag at its widest, the columns between the top and your hand and clear of
 * the partner's row and the wide tags, the trump marker clear of your hand, and no part of the cross near the trump
 * marker or a blocker.
 */
function fits(cross: Cross, room: Room): boolean {
  const { size, columns } = cross;
  const acrossRoom = cross.playY - size.across - (TILE_W / 2) * size.scale - cross.rowBottom;
  const tags = cross.tags.map((t) => tagBox(t));
  const wideTags = [tags[0], tags[2]].filter((t) => t !== undefined);
  const parts = [...columns, cross.partner, cross.lead, ...playedBoxes(cross), ...tags];
  const trump = room.trump(size);
  const blockers = [...room.blockers, trump];
  return (
    cross.tags[1].maxW >= SIDE_TAG &&
    acrossRoom >= TAG_H + 2 * GAP &&
    columns[0].y >= room.top &&
    columns[0].y + columns[0].h <= room.handTop - GAP &&
    !near(trump, room.hand) &&
    !columns.some((column) => near(column, cross.partner) || wideTags.some((t) => near(column, t))) &&
    !parts.some((part) => blockers.some((b) => near(part, b)))
  );
}

/**
 * The biggest cross that fits, its opponent scale to a hundredth, and whether it fits at all. When even the smallest
 * scale does not fit, it is used anyway: the screen is too small for the table, and a cramped cross beats none.
 */
function biggest(room: Room): { readonly cross: Cross; readonly ok: boolean } {
  const at = (s: number): Cross => build(sizes(s), room);
  let low = MIN_OPPONENT;
  let high = MAX_OPPONENT;
  if (fits(at(high), room)) return { cross: at(high), ok: true };
  while (high - low > 0.005) {
    const mid = (low + high) / 2;
    if (fits(at(mid), room)) low = mid;
    else high = mid;
  }
  return { cross: at(low), ok: fits(at(low), room) };
}

/** The trump marker's size against its smallest: the LEAD box's width against its smallest. */
function trumpScale(size: Sizes): number {
  return size.leadW / LEAD_MIN;
}

/**
 * Where the trump marker may go: the table's top-left corner, under the menu; sideways also the bottom-left corner,
 * beside your hand.
 */
function trumpCorners(area: Box, margin: number, below: number, sideways: boolean): Corner[] {
  const sized = (size: Sizes, y: (h: number) => number): Box => {
    const k = trumpScale(size);
    return { x: area.x + margin, y: y(TRUMP_H * k), w: TRUMP_W * k, h: TRUMP_H * k };
  };
  const topLeft: Corner = (size) => sized(size, () => below);
  const bottomLeft: Corner = (size) => sized(size, (h) => area.y + area.h - margin - h);
  return sideways ? [topLeft, bottomLeft] : [topLeft];
}

type CrossPart = Omit<Geometry, "w" | "h" | "sideways" | "menu" | "bones" | "drawer" | "history" | "scores">;

/** A bid label's box, centred on its played spot. */
function labelBox(spot: Point, w = LABEL_W): Box {
  return { x: spot.x - w / 2, y: spot.y - TAG_H / 2, w, h: TAG_H };
}

/** The parts of `open` above, below, left and right of the labels, a gap clear of them, that have room. */
function roomsBeside(open: Box, labels: readonly Box[]): Box[] {
  const left = Math.min(...labels.map((b) => b.x)) - GAP;
  const right = Math.max(...labels.map((b) => b.x + b.w)) + GAP;
  const top = Math.min(...labels.map((b) => b.y)) - GAP;
  const bottom = Math.max(...labels.map((b) => b.y + b.h)) + GAP;
  const openRight = open.x + open.w;
  const openBottom = open.y + open.h;
  return [
    { x: open.x, y: open.y, w: open.w, h: top - open.y },
    { x: open.x, y: bottom, w: open.w, h: openBottom - bottom },
    { x: open.x, y: open.y, w: left - open.x, h: open.h },
    { x: right, y: open.y, w: openRight - right, h: open.h },
  ].filter((room) => room.w > 0 && room.h > 0);
}

/**
 * The cross, for the trump corner that lets it be biggest (the first on a tie, and one where it fits before one where
 * it doesn't). Upright (no menu on the table) it hangs below the scores; sideways the menu is on the table, the
 * partner's row rises to the top beside it, and nothing comes near it.
 */
function fitCross(area: Box, top: number, margin: number, menu: Box | null): CrossPart {
  const hand = handRow(area, margin);
  const handTop = hand.y - (TILE_H / 2) * hand.scale;
  const handLength = rowLength(hand.scale);
  const handBox: Box = { x: hand.x - handLength / 2, y: handTop, w: handLength, h: TILE_H * hand.scale };
  const below = menu === null ? top : menu.y + menu.h + GAP;
  const blockers = menu === null ? [] : [menu];
  const options = trumpCorners(area, margin, below, menu !== null).map((trump) => ({
    trump,
    ...biggest({ area, top, handTop, margin, hand: handBox, trump, blockers }),
  }));
  const better = (a: (typeof options)[number], b: (typeof options)[number]): boolean =>
    b.ok && (!a.ok || b.cross.size.scale > a.cross.size.scale);
  const { cross, trump } = options.reduce((a, b) => (better(a, b) ? b : a));
  const { size, columns } = cross;
  const step = PITCH * TILE_W * size.scale;
  const openTop = Math.max(top, below);
  const open: Box = { x: area.x + margin, y: openTop, w: area.w - 2 * margin, h: handTop - margin - openTop };
  // A side seat's tag ends a gap short of the tile lying at its spot; its label keeps within that tile.
  const sideLabelW = Math.min(LABEL_W, TILE_H * size.scale);
  const labels: PerPlace<Box> = [
    labelBox(cross.spots[0]),
    labelBox(cross.spots[1], sideLabelW),
    labelBox(cross.spots[2]),
    labelBox(cross.spots[3], sideLabelW),
  ];
  return {
    table: { x: area.x, y: top, w: area.w, h: handTop - top },
    open,
    labels,
    bidRooms: roomsBeside(open, labels),
    rows: [
      hand,
      { x: columns[0].x + columns[0].w / 2, y: cross.playY, dx: 0, dy: step, rot: 270, scale: size.scale },
      { x: area.x + area.w / 2, y: top + (TILE_H / 2) * size.scale, dx: -step, dy: 0, rot: 180, scale: size.scale },
      { x: columns[1].x + columns[1].w / 2, y: cross.playY, dx: 0, dy: -step, rot: 90, scale: size.scale },
    ],
    spots: cross.spots,
    played: size.scale,
    tags: cross.tags,
    lead: cross.lead,
    trump: trump(size),
    trumpScale: trumpScale(size),
  };
}
