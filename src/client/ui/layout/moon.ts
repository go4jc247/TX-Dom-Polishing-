// Texas Moon's screen (docs/PLAN-TN51-MOON.md, Layouts): its table is Texas 42's cross (cross.ts) with the widow lying
// flat at the top centre, its caption under it, instead of a partner's row; places 0 you (bottom), 1 left, 2 right.
// Its history and three score boxes: upright the history across the top with the boxes under it, one per seat, side
// by side; sideways the boxes stacked down the panel's left side and the history beside them. Each winner's tricks
// gather in a group centred on that player's box (history.ts places them).

import type { Arrange, Board, Box, Side, TablePart, TableRoom } from "./frame.ts";
import { SCORES_GAP, slotAt, TILE_H, TILE_W } from "./frame.ts";
import { sideHistory, standingUnit, standingWidth, topHistory } from "./panel.ts";
import type { Head } from "./cross.ts";
import { fitCrossWith } from "./cross.ts";

/** The widow's caption (WIDOW, then DISCARD) under its tile. */
const CAPTION_W = 64;
const CAPTION_H = 14;
const CAPTION_GAP = 2;
/** Room between the history and the score boxes for the strip in each winner's colour under (or beside) a group. */
export const STRIP_ROOM = 6;
/** The score boxes' gap between each other (screens.css .scores). */
const BOX_GAP = 6;
/** Upright, a score box holds its name and points, and the bid or tricks line under them. */
const BOXES_H = 44;
/** Sideways, the boxes' column is this wide, the history standing beside it (moonSideOf). */
const BOXES_MIN_W = 84;
/** Sideways a box is at least this tall: its name, points and line, one under another. */
const BOX_MIN_H = 54;
const SEATS = 3;

/** The widow along the top of the cross: a tile lying flat, its caption under it, as wide as the wider of the two. */
const WIDOW: Head = {
  size: (size) => ({
    w: Math.max(TILE_H * size.scale, CAPTION_W),
    h: TILE_W * size.scale + CAPTION_GAP + CAPTION_H,
  }),
  seated: false,
};

/** The cross's places without the top's (place 2), which is the widow's: you, left, right. */
function withoutTop<T>(values: readonly T[]): T[] {
  return values.filter((_, place) => place !== 2);
}

export function fitMoon(room: TableRoom): TablePart {
  const { part, cross } = fitCrossWith(room, WIDOW);
  const head = cross.partner;
  const cx = head.x + head.w / 2;
  const tileH = TILE_W * cross.size.scale;
  return {
    ...part,
    rows: withoutTop(part.rows),
    shownRows: withoutTop(part.rows),
    spots: withoutTop(part.spots),
    tags: withoutTop(part.tags),
    widow: {
      tile: { x: cx, y: head.y + tileH / 2 },
      caption: { x: cx - CAPTION_W / 2, y: head.y + tileH + CAPTION_GAP, w: CAPTION_W, h: CAPTION_H },
    },
  };
}

/** The centre of each of three boxes laid side by side along `length` from `start`, with BOX_GAP between them. */
function centres(start: number, length: number): number[] {
  const each = (length - (SEATS - 1) * BOX_GAP) / SEATS;
  return Array.from({ length: SEATS }, (_, seat) => start + seat * (each + BOX_GAP) + each / 2);
}

/**
 * Sideways, Texas Moon's own side panel (John, 2026-12-13: "put it almost to the far right with a little bit of padding
 * and have the scores up next to it ... make the trick history a little bit taller"): the boxes' column and beside it
 * the history standing the panel's whole height, the BONES and sound buttons in a strip at the screen's edge.
 */
export function moonSideOf(board: Pick<Board, "places" | "tricks">): Side {
  return { width: (h) => BOXES_MIN_W + STRIP_ROOM + standingWidth(standingUnit(h, board, 0), board) };
}

/** Texas Moon's history and score boxes: a group of slots for each seat's tricks, centred on that seat's box. */
export const moonTop: Arrange = (panel, sideways, board) => {
  if (!sideways) {
    const flat = topHistory(panel, board, Infinity, 0);
    const scores: Box = {
      x: panel.x,
      y: flat.box.y + flat.box.h + STRIP_ROOM + SCORES_GAP,
      w: panel.w,
      h: BOXES_H,
    };
    return { history: { ...flat, groups: centres(scores.x, scores.w).map((x) => slotAt(flat, x)) }, scores };
  }
  const boxesW = BOXES_MIN_W;
  const column: Box = { ...panel, x: panel.x + boxesW + STRIP_ROOM, w: panel.w - boxesW - STRIP_ROOM };
  const side = sideHistory(column, board, 0);
  const h = Math.min(panel.h, Math.max(side.box.h, SEATS * BOX_MIN_H + (SEATS - 1) * BOX_GAP));
  const scores: Box = { x: panel.x, y: side.box.y, w: boxesW, h };
  return { history: { ...side, groups: centres(scores.y, scores.h).map((y) => slotAt(side, y)) }, scores };
};
