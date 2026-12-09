// The trick history and the score boxes: where they go above the table upright, or in the side panel sideways. The
// teams' arrangement every team game had (teamsTop: the scores under the history), and Tennessee 51's sideways
// (teamsSide, John 2026-12-09: a thin score line across the top and the history the upright one turned a quarter
// under it, its tiles standing). Texas Moon's own is in moon.ts.

import type { Arrange, Board, Box, History, Side } from "./frame.ts";
import { cellSize, HISTORY_PAD, MAX_OPPONENT, SCORES_GAP, TEAM_GAP, TILE_W } from "./frame.ts";

/** The high bid's line under the two teams' score boxes, and the gap above it (screens.css .bidLine). */
const BID_LINE_H = 16;
const SCORES_H = 44 + BID_LINE_H;
/** Sideways a score box holds its name and points on one line and its marks under them (B7). */
const SCORES_TALL = 62 + BID_LINE_H;
/** Sideways, the history's tiles stand only at this scale or more: on a phone they lie flat (R-015). */
const STANDING_MIN = 0.5;
/** Tennessee 51's score line over its side history: its height, and the least width its two boxes need. */
const SCORE_LINE_H = 54 + BID_LINE_H;
const SCORE_LINE_W = 188;

/** What a history's size needs from the game: its seats (cells) and its tricks (slots). */
type Seats = Pick<Board, "places" | "tricks">;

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

/** The standing history's tile width (a unit) in a column `h` high: as tall as fits, at most the other seats' biggest. */
function standingUnit(h: number, board: Seats, gap: number): number {
  const per = cellSize({ scale: 1 / TILE_W, rot: 0 }).h;
  const tall = (h - 2 * HISTORY_PAD - (board.tricks - 1)) / ((board.tricks + gap) * per);
  return Math.min(tall, MAX_OPPONENT * TILE_W);
}

/** How wide the standing history is at a unit: a cell per seat, a pixel between, padded. */
function standingWidth(unit: number, board: Seats): number {
  return board.places * unit + (board.places - 1) + 2 * HISTORY_PAD;
}

/** Tennessee 51's side panel: as wide as its history standing under the score line, and the score line's least. */
export function teamsSideOf(board: Seats): Side {
  const under = (h: number): number => h - SCORE_LINE_H - SCORES_GAP;
  return { width: (h) => Math.max(SCORE_LINE_W, standingWidth(standingUnit(under(h), board, TEAM_GAP), board)) };
}

/**
 * Sideways (Tennessee 51, John 2026-12-09, after his game): a thin line of the two score boxes across the top, and
 * under it the upright history turned a quarter, a row per trick, the tiles standing as tall as the rest of the panel
 * lets them, team 1's from the top and team 2's from the bottom. Upright, the teams' arrangement.
 */
export const teamsSide: Arrange = (panel, sideways, board, tallest) => {
  if (!sideways) return teamsTop(panel, sideways, board, tallest);
  const scores: Box = { x: panel.x, y: panel.y, w: panel.w, h: SCORE_LINE_H };
  const room = panel.h - SCORE_LINE_H - SCORES_GAP;
  const unit = standingUnit(room, board, TEAM_GAP);
  const cell = cellSize({ scale: unit / TILE_W, rot: 0 });
  const w = standingWidth(unit, board);
  const h = (board.tricks + TEAM_GAP) * cell.h + board.tricks - 1 + 2 * HISTORY_PAD;
  const box: Box = { x: panel.x + (panel.w - w) / 2, y: panel.y + SCORE_LINE_H + SCORES_GAP, w, h };
  const scale = unit / TILE_W;
  const history: History = {
    box,
    scale,
    across: false,
    rot: 0,
    slots: board.tricks,
    cells: board.places,
    groups: null,
  };
  return { history, scores };
};
