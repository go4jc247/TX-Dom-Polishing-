// The trick history and the score boxes: where they go above the table upright, or in the side panel sideways. The
// teams' arrangement upright (teamsTop: the scores under the history), and sideways (teamsSide, John 2026-12-13: the
// history the upright one turned a quarter, its tiles standing, down the panel's whole height at the right, and the two
// teams' boxes stacked to its left). Texas Moon's own is in moon.ts.

import type { Arrange, Board, Box, History, Side } from "./frame.ts";
import { cellSize, HISTORY_PAD, MAX_OPPONENT, SCORES_GAP, TEAM_GAP, TILE_W } from "./frame.ts";

/** The high bid's line under the two teams' score boxes, and the gap above it (screens.css .bidLine). */
const BID_LINE_H = 16;
const SCORES_H = 44 + BID_LINE_H;
/** Sideways a score box holds its name and points on one line and its marks under them (B7). */
const SCORES_TALL = 62 + BID_LINE_H;
/** Sideways, the teams' boxes stacked left of the history: their column's width, and its height (two tall boxes). */
const SCORE_COLUMN_W = 76;
const SCORE_COLUMN_H = 2 * (SCORES_TALL - BID_LINE_H) + 6 + BID_LINE_H;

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
 * Sideways: the upright history turned a quarter clockwise, in the panel on the right: a slot (row) per trick, `gap`
 * slots between the teams' (team 2's filled from the bottom), its tiles standing, turned with it (John, 2026-12-13: "the
 * dominoes need to be vertical ... rotate the whole thing 90° clockwise ... for every single game"; R-081, which
 * replaces R-015's flat tiles on a phone). Never bigger than the other seats' tiles.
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
  return fit(0);
}

/** The standing history's tile width (a unit) in a column `h` high: as tall as fits, at most the other seats' biggest. */
export function standingUnit(h: number, board: Seats, gap: number): number {
  const per = cellSize({ scale: 1 / TILE_W, rot: 0 }).h;
  const tall = (h - 2 * HISTORY_PAD - (board.tricks - 1)) / ((board.tricks + gap) * per);
  return Math.min(tall, MAX_OPPONENT * TILE_W);
}

/** How wide the standing history is at a unit: a cell per seat, a pixel between, padded. */
export function standingWidth(unit: number, board: Seats): number {
  return board.places * unit + (board.places - 1) + 2 * HISTORY_PAD;
}

/** The teams' side panel: the score boxes' column, and beside it the history standing the panel's whole height. */
export function teamsSideOf(board: Seats): Side {
  return { width: (h) => SCORE_COLUMN_W + SCORES_GAP + standingWidth(standingUnit(h, board, TEAM_GAP), board) };
}

/**
 * Sideways (John, 2026-12-13, after his review: "expand this out so it has a full vertical of the screen ... the team
 * one and two could go to the left of it stacked on top of each other"): the upright history turned a quarter down the
 * panel's right side, a row per trick, the tiles standing as tall as the whole panel lets them, team 1's from the top
 * and team 2's from the bottom; the two score boxes stacked at the top left of it. Upright, the teams' arrangement.
 */
export const teamsSide: Arrange = (panel, sideways, board, tallest) => {
  if (!sideways) return teamsTop(panel, sideways, board, tallest);
  const across = panel.w - SCORE_COLUMN_W - SCORES_GAP - (board.places - 1) - 2 * HISTORY_PAD;
  const unit = Math.min(standingUnit(panel.h, board, TEAM_GAP), across / board.places);
  const cell = cellSize({ scale: unit / TILE_W, rot: 0 });
  const w = standingWidth(unit, board);
  const h = (board.tricks + TEAM_GAP) * cell.h + board.tricks - 1 + 2 * HISTORY_PAD;
  const box: Box = { x: panel.x + panel.w - w, y: panel.y, w, h };
  const scores: Box = { x: panel.x, y: panel.y, w: box.x - SCORES_GAP - panel.x, h: SCORE_COLUMN_H };
  const history: History = {
    box,
    scale: unit / TILE_W,
    across: false,
    rot: 0,
    slots: board.tricks,
    cells: board.places,
    groups: null,
  };
  return { history, scores };
};
