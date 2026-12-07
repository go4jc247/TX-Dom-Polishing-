// Where everything goes for a screen size, round the table every game shares (docs/PLAN-TN51-MOON.md, Layouts): the
// Menu and BONES buttons, the trick history and the scores (above the table upright, in a panel on the right
// sideways), your hand along the bottom, the open middle the cards sit in and the bid rooms in it, and the corners the
// trump marker may take. A game's table shape (cross.ts for Texas 42) fits the other seats into what the frame leaves.
// Pure geometry in CSS pixels: sprites.ts puts the tiles on it.

import type { Team } from "../../../engine/seats.ts";
import { drawerHeight, sideDrawer } from "../bones.ts";

/** The screen's safe-area insets: what the notch, the clock and the home bar cover. */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** A seat as placed round the table, counted from you (0, along the bottom) to the left, one per seat. */
export type Place = number;
/** One entry per place, indexed by place. */
export type PerPlace<T> = readonly T[];

/** The entry for place. A place beyond the table is a bug in the caller, so it throws. */
export function atPlace<T>(values: PerPlace<T>, place: Place): T {
  const value = values[place];
  if (value === undefined) throw new RangeError(`place ${place} is not at this table`);
  return value;
}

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
  /** Slots: one per trick in a hand. */
  readonly slots: number;
  /** Cells in a slot: one per seat. */
  readonly cells: number;
  /**
   * Where each side's tricks gather, by side: the slot each group of a winner's tricks centres on (Texas Moon's, under
   * that player's score box); null where tricks go by team, team 1's from the start and team 2's from the end.
   */
  readonly groups: readonly number[] | null;
}

/** A seat's name tag: sized to its name, between `minW` and `maxW`, growing from its anchor point toward `align`. */
export interface TagSpot extends Point {
  readonly minW: number;
  readonly maxW: number;
  /** Which part of the tag sits at the point: its left end, its middle or its right end. */
  readonly align: "start" | "middle" | "end";
}

/** What a table shape places: everything at the seats, the LEAD box and the trump marker. */
export interface TablePart {
  /** Each seat's hand; yours (place 0) is the frame's. */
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
  /** Texas Moon's widow spot: its tile's centre (lying flat at `played` scale) and its caption; null in other games. */
  readonly widow: Widow | null;
}

export interface Widow {
  readonly tile: Point;
  readonly caption: Box;
}

export interface Geometry extends TablePart {
  readonly w: number;
  readonly h: number;
  /** Wider than tall: the history and the scores sit in a panel on the right, and the score boxes stack (B7). */
  readonly sideways: boolean;
  /** The safe area left of the side panel (all of it upright): what a tile may grow into (sprites.ts). */
  readonly playArea: Box;
  readonly menu: Box;
  readonly bones: Box;
  /**
   * The BONES drawer: over the history upright; sideways, from under the BONES button down to the bottom margin,
   * reaching left over the table, three quarters of the most that fits there (R-022, R-035). Its height follows.
   */
  readonly drawer: Box;
  readonly history: History;
  readonly scores: Box;
  /** The felt, from the scores (or the top) down to your hand. */
  readonly table: Box;
  /**
   * The open middle, where a panel (bid, trump, hand end) sits: between the top of the table and your hand. It may
   * cover the other seats' tiles and tags and the trump marker, never your hand, the buttons, the scores or the
   * history.
   */
  readonly open: Box;
  /**
   * Each seat's cutout (R-027): the box its played tile lies in, outlined for the whole hand. The bids lie in them
   * while bidding, and the winning bid stays in its bidder's through the hand, under a tile played there.
   */
  readonly cutouts: PerPlace<Box>;
  /**
   * Where the bid card may go: the parts of the open middle above, below, left and right of the cutouts, so the card
   * never covers a bid (D3), then the trick history's part of the screen, which is empty while bidding (R-026). Parts
   * with no room are left out.
   */
  readonly bidRooms: readonly Box[];
}

/** The trump marker at a LEAD box's width, in one of the corners it may go to. */
export type Corner = (leadW: number) => Box;

/** What a table shape is fitted into: the table from `top` down to your hand, round the boxes already placed. */
export interface TableRoom {
  /** The safe area left of the side panel (all of it upright). */
  readonly area: Box;
  readonly top: number;
  readonly margin: number;
  /** Sideways the menu lies on the table, and no part of the table may come near it. */
  readonly menu: Box | null;
  /** Tiles in a full hand. */
  readonly tricks: number;
  /** Your hand, its top edge, and the box your full hand covers, which the trump marker may not come near. */
  readonly hand: Row;
  readonly handTop: number;
  readonly handBox: Box;
  /** Where the trump marker may go, first choice first. */
  readonly corners: readonly Corner[];
}

/** A game's table: the other seats, the played tiles, the LEAD box and the trump marker, fitted into the frame. */
export type TableShape = (room: TableRoom) => TablePart;

/** What sits above the table upright, or in the side panel sideways. */
export interface Top {
  readonly history: History;
  readonly scores: Box;
}

/**
 * How a game arranges the history and the score boxes in `panel`: across the top upright (its height is open), the
 * side panel sideways. `tallest` is the most of the height an upright history may take.
 */
export type Arrange = (panel: Box, sideways: boolean, board: Board, tallest: number) => Top;

/** What the layout needs from the game being drawn (boards.ts gives each game's). */
export interface Board {
  /** Seats round the table: a history cell each. */
  readonly places: number;
  /** Tricks in a hand: history slots, and tiles in a full hand. */
  readonly tricks: number;
  /** The BONES drawer's rows (as many as its columns). */
  readonly bonesRows: number;
  readonly fit: TableShape;
  /**
   * Upright, the most of the safe area's height the history may take (Tennessee 51's six cells a trick would take
   * too much at the screen's width), or null where it spans the width whatever its height.
   */
  readonly historyShare: number | null;
  /** How the history and scores are arranged: the teams' (teamsTop), or the game's own. */
  readonly arrange: Arrange;
}

/** A tile at scale 1, upright. */
export const TILE_W = 56;
export const TILE_H = 112;
/** Tiles in a row are this many tile widths apart. */
export const PITCH = 1.08;
export const TAG_H = 22;
export const GAP = 6;
/** The other seats' tiles at their smallest, the floor every table shape searches down to. */
export const MIN_OPPONENT = 0.15;
/** The other seats' tiles at their biggest, and so the history's. */
export const MAX_OPPONENT = 0.9;
const BUTTON_H = 40;
/** Upright, the buttons sit this far under the top safe area, so iOS's blur under the clock clears them (I6). */
const CLOCK_ROOM = 16;
const SCORES_H = 44;
/** Sideways a score box holds its name and points on one line and its marks under them (B7). */
const SCORES_TALL = 62;
const HISTORY_PAD = 4;
/** Sideways, the history's tiles stand only at this scale or more: on a phone they lie flat (R-015). */
const STANDING_MIN = 0.5;
/**
 * The trump marker at its smallest, when the LEAD box is at its smallest: a square as wide as the marker (John's is
 * 34px, R-009) with its TRUMP caption under it.
 */
const TRUMP_W = 34;
const TRUMP_H = 48;
const LEAD_MIN = 40;
/** Team 2's slots sit this many slots further along, apart from team 1's. */
const TEAM_GAP = 0.25;
/** The gap between the history and the score boxes. */
export const SCORES_GAP = 4;

/** How long a full row of `n` tiles is, end to end, at a scale. */
export function rowLength(scale: number, n: number): number {
  return ((n - 1) * PITCH + 1) * TILE_W * scale;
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
  return cellAt(history, teamSlot(history, team, k), place);
}

/** The slot of the `k`th trick (from 0) a team took: team 1's from the start, team 2's from the end. */
export function teamSlot(history: History, team: number, k: number): number {
  return team === 0 ? k : history.slots - 1 - k + TEAM_GAP;
}

/**
 * The centre of the cell at `slot` (from 0; a slot part way along sits that share of a cell further, with no gap) for
 * the seat at `place`. Slots are a cell apart, with a pixel between them.
 */
export function cellAt(history: History, slot: number, place: Place): Point {
  const { box, across } = history;
  const cell = cellSize(history);
  const size = across ? cell.w : cell.h;
  const along = HISTORY_PAD + Math.floor(slot) * (size + 1) + (slot % 1) * size;
  return across
    ? { x: box.x + along + cell.w / 2, y: box.y + HISTORY_PAD + place * (cell.h + 1) + cell.h / 2 }
    : { x: box.x + HISTORY_PAD + place * (cell.w + 1) + cell.w / 2, y: box.y + along + cell.h / 2 };
}

/**
 * The slot whose cell centre lies `at` pixels across (or down) the screen, part way along where it falls between two:
 * the inverse of cellAt, near enough to centre a group of slots on a point.
 */
export function slotAt(history: History, at: number): number {
  const cell = cellSize(history);
  const size = history.across ? cell.w : cell.h;
  const first = (history.across ? history.box.x : history.box.y) + HISTORY_PAD + size / 2;
  return (at - first) / (size + 1);
}

/** The box one tile of the history covers, lying flat or standing. */
export function cellSize(history: Pick<History, "scale" | "rot">): { readonly w: number; readonly h: number } {
  const unit = TILE_W * history.scale;
  return history.rot === 0 ? { w: unit, h: 2 * unit } : { w: 2 * unit, h: unit };
}

/** A tag's box at width `w` (its widest unless given), from its anchor point. */
export function tagBox(tag: TagSpot, w = tag.maxW): Box {
  const left = { start: tag.x, middle: tag.x - w / 2, end: tag.x - w }[tag.align];
  return { x: left, y: tag.y - TAG_H / 2, w, h: TAG_H };
}

/** A cutout: the box a tile played at `spot` covers, lying flat at the `played` scale. */
export function cutoutAt(spot: Point, played: number): Box {
  const w = TILE_H * played;
  const h = TILE_W * played;
  return { x: spot.x - w / 2, y: spot.y - h / 2, w, h };
}

/** The LEAD box's size, and how far from its centre the played tiles lie: above or below it, and beside it. */
export interface LeadSize {
  readonly leadW: number;
  readonly leadH: number;
  readonly across: number;
  readonly beside: number;
}

/** The LEAD box at an opponent scale (it grows with the seats' tiles), and the played tiles round it, lying flat. */
export function leadAt(scale: number): LeadSize {
  const leadW = Math.max(LEAD_MIN, 71 * scale + 4);
  const leadH = 1.4 * leadW;
  return { leadW, leadH, across: leadH / 2 + 8 + (TILE_W / 2) * scale, beside: leadW / 2 + 4 + (TILE_H / 2) * scale };
}

/** A table shape at the size a search found, and whether it fits. */
export interface Found<T> {
  readonly table: T;
  readonly ok: boolean;
}

/**
 * The biggest size from `low` to `high`, to a two-hundredth, at which the table `at` builds fits, and whether any does.
 * When even the smallest does not, it is used anyway: the screen is too small for the table, and a cramped one beats
 * none.
 */
export function biggestFitting<T>(
  at: (size: number) => T,
  fits: (table: T) => boolean,
  low: number,
  high: number,
): Found<T> {
  if (fits(at(high))) return { table: at(high), ok: true };
  let least = low;
  let most = high;
  while (most - least > 0.005) {
    const mid = (least + most) / 2;
    if (fits(at(mid))) least = mid;
    else most = mid;
  }
  return { table: at(least), ok: fits(at(least)) };
}

/** The trump marker's size against its smallest: the LEAD box's width against its smallest. */
export function trumpScale(leadW: number): number {
  return leadW / LEAD_MIN;
}

export function layout(w: number, h: number, insets: Insets, board: Board): Geometry {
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
  // What sits above the table: across the top upright; sideways, the panel on the right, from its left edge to the
  // margin, down to the bottom margin.
  const panel: Box = sideways
    ? { x: area.x + area.w, y: top, w: panelW - margin, h: safe.y + safe.h - margin - top }
    : { x: safe.x + margin, y: top, w: safe.w - 2 * margin, h: 0 };
  const tallest = board.historyShare === null ? Infinity : board.historyShare * safe.h;
  const { history, scores } = board.arrange(panel, sideways, board, tallest);
  const menu: Box = { x: safe.x + margin, y: buttonsY, w: 96, h: BUTTON_H };
  const tableTop = sideways ? safe.y + margin : scores.y + scores.h + margin;
  const bones: Box = { x: safe.x + safe.w - margin - 104, y: buttonsY, w: 104, h: BUTTON_H };
  // Sideways the drawer may take from under the BONES button to the bottom margin, and left to the left margin (R-022).
  const room: Box = { x: menu.x, y: top, w: bones.x + bones.w - menu.x, h: safe.y + safe.h - margin - top };
  const table = fitTable(area, tableTop, margin, sideways ? menu : null, board);
  return {
    w,
    h,
    sideways,
    playArea: area,
    menu,
    bones,
    drawer: sideways ? sideDrawer(room, board.bonesRows) : { ...panel, h: drawerHeight(panel.w, board.bonesRows) },
    history,
    scores,
    ...table,
    // The history holds only this hand's tricks, so it is empty while bidding: the bid card may sit over it (R-026),
    // but not past it, where Texas Moon's score boxes beside it show the bids.
    bidRooms: [...table.bidRooms, history.box],
  };
}

/**
 * The teams' arrangement (Texas 42, Tennessee 51): the history, then the two score boxes under it, side by side.
 * Sideways the history has all of the panel's height that the scores under it leave.
 */
export const teamsTop: Arrange = (panel, sideways, board, tallest) => {
  const scoresH = sideways ? SCORES_TALL : SCORES_H;
  const column: Box = sideways ? { ...panel, h: panel.h - scoresH - SCORES_GAP } : panel;
  const history = sideways ? sideHistory(column, board, TEAM_GAP) : topHistory(column, board, tallest, TEAM_GAP);
  const scores: Box = { x: column.x, y: history.box.y + history.box.h + SCORES_GAP, w: column.w, h: scoresH };
  return { history, scores };
};

/**
 * Upright: a box across the top, a slot (column) of flat tiles per trick, `gap` slots between the teams' (team 2's
 * filled from the right). As wide as the
 * column, unless that makes it taller than `tallest` (six cells to a slot can): then that tall, and centred.
 */
export function topHistory(column: Box, board: Board, tallest: number, gap: number): History {
  const { tricks: slots, places: cells } = board;
  const wide = (column.w - 2 * HISTORY_PAD - (slots - 1)) / (2 * (slots + gap));
  const unit = Math.min(wide, (tallest - 2 * HISTORY_PAD - (cells - 1)) / cells);
  const w = unit === wide ? column.w : 2 * (slots + gap) * unit + (slots - 1) + 2 * HISTORY_PAD;
  return {
    box: { x: column.x + (column.w - w) / 2, y: column.y, w, h: cells * unit + (cells - 1) + 2 * HISTORY_PAD },
    scale: unit / TILE_W,
    across: true,
    rot: 90,
    slots,
    cells,
    groups: null,
  };
}

/**
 * Sideways: the box turned a quarter, in the panel on the right: a slot (row) per trick, `gap` slots between the teams'
 * (team 2's filled from the bottom). On a roomy panel (a desktop's) the tiles stand, turned with the box as your hand is, where that keeps them
 * bigger and at least half size; on a phone on its side they lie flat (R-015). Never bigger than the other seats' tiles.
 */
export function sideHistory(column: Box, board: Board, gap: number): History {
  const { tricks: slots, places: cells } = board;
  const fit = (rot: number): History => {
    const per = cellSize({ scale: 1 / TILE_W, rot });
    const wide = (column.w - 2 * HISTORY_PAD - (cells - 1)) / (cells * per.w);
    const tall = (column.h - 2 * HISTORY_PAD - (slots - 1)) / ((slots + gap) * per.h);
    const unit = Math.min(wide, tall, MAX_OPPONENT * TILE_W);
    const cell = cellSize({ scale: unit / TILE_W, rot });
    const w = cells * cell.w + (cells - 1) + 2 * HISTORY_PAD;
    const h = (slots + gap) * cell.h + slots - 1 + 2 * HISTORY_PAD;
    const box = { x: column.x + (column.w - w) / 2, y: column.y, w, h };
    return { box, scale: unit / TILE_W, across: false, rot, slots, cells, groups: null };
  };
  const standing = fit(0);
  const flat = fit(90);
  return standing.scale >= flat.scale && standing.scale >= STANDING_MIN ? standing : flat;
}

/** Your hand: as big as fits the width and 22% of the height (at most 1.6), its centre above the bottom margin. */
function handRow(area: Box, margin: number, tricks: number): Row {
  const scale = Math.min((area.w - 2 * margin) / rowLength(1, tricks), (0.22 * area.h) / TILE_H, 1.6);
  const y = area.y + area.h - (margin + 4) - (TILE_H / 2) * scale;
  return { x: area.x + area.w / 2, y, dx: PITCH * TILE_W * scale, dy: 0, rot: 0, scale };
}

/**
 * Where the trump marker may go: the table's top-left corner, under the menu; sideways also the bottom-left corner,
 * beside your hand.
 */
function trumpCorners(area: Box, margin: number, below: number, sideways: boolean): Corner[] {
  const sized = (leadW: number, y: (h: number) => number): Box => {
    const k = trumpScale(leadW);
    return { x: area.x + margin, y: y(TRUMP_H * k), w: TRUMP_W * k, h: TRUMP_H * k };
  };
  const topLeft: Corner = (leadW) => sized(leadW, () => below);
  const bottomLeft: Corner = (leadW) => sized(leadW, (h) => area.y + area.h - margin - h);
  return sideways ? [topLeft, bottomLeft] : [topLeft];
}

/** The parts of `open` above, below, left and right of the cutouts, a gap clear of them, that have room. */
function roomsBeside(open: Box, cutouts: readonly Box[]): Box[] {
  const left = Math.min(...cutouts.map((b) => b.x)) - GAP;
  const right = Math.max(...cutouts.map((b) => b.x + b.w)) + GAP;
  const top = Math.min(...cutouts.map((b) => b.y)) - GAP;
  const bottom = Math.max(...cutouts.map((b) => b.y + b.h)) + GAP;
  const openRight = open.x + open.w;
  const openBottom = open.y + open.h;
  return [
    { x: open.x, y: open.y, w: open.w, h: top - open.y },
    { x: open.x, y: bottom, w: open.w, h: openBottom - bottom },
    { x: open.x, y: open.y, w: left - open.x, h: open.h },
    { x: right, y: open.y, w: openRight - right, h: open.h },
  ].filter((room) => room.w > 0 && room.h > 0);
}

type TableArea = Pick<Geometry, "table" | "open" | "cutouts" | "bidRooms">;

/**
 * Your hand along the bottom, the game's table fitted between `top` and it, and the open middle. Upright (no menu on
 * the table) the table hangs below the scores; sideways the menu is on the table, and the trump marker's top corner
 * is under it.
 */
function fitTable(area: Box, top: number, margin: number, menu: Box | null, board: Board): TablePart & TableArea {
  const hand = handRow(area, margin, board.tricks);
  const handTop = hand.y - (TILE_H / 2) * hand.scale;
  const handLength = rowLength(hand.scale, board.tricks);
  const handBox: Box = { x: hand.x - handLength / 2, y: handTop, w: handLength, h: TILE_H * hand.scale };
  const below = menu === null ? top : menu.y + menu.h + GAP;
  const corners = trumpCorners(area, margin, below, menu !== null);
  const part = board.fit({ area, top, margin, menu, tricks: board.tricks, hand, handTop, handBox, corners });
  const openTop = Math.max(top, below);
  const open: Box = { x: area.x + margin, y: openTop, w: area.w - 2 * margin, h: handTop - margin - openTop };
  const cutouts = part.spots.map((spot) => cutoutAt(spot, part.played));
  return {
    ...part,
    table: { x: area.x, y: top, w: area.w, h: handTop - top },
    open,
    cutouts,
    bidRooms: roomsBeside(open, cutouts),
  };
}
