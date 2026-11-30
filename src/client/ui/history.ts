// Where each trick taken goes in the trick history (layout/frame.ts places the cells): in the partnership games by team,
// team 1's from the start and team 2's from the end; in Texas Moon grouped by winner, each group centred on its
// player's score box (the history's groups), the groups kept in seat order, apart and inside the history, so a group
// slides along when an earlier one grows. Also the strip in the winner's colour along each of Texas Moon's groups.

import { GAMES } from "../../engine/games.ts";
import type { Box, History, Point } from "./layout/frame.ts";
import { cellAt, cellSize, teamSlot } from "./layout/frame.ts";
import type { Table } from "./table.ts";

/** The strip's thickness, and its gap from the history's tiles. */
const STRIP = 3;
const STRIP_GAP = 2;

/** Where each group of `counts[side]` slots starts: centred on its anchor, then kept in order, apart and inside. */
export function groupStarts(counts: readonly number[], anchors: readonly number[], slots: number): number[] {
  const starts = counts.map((n, side) => (anchors[side] ?? 0) - (n - 1) / 2);
  const sides = counts.flatMap((n, side) => (n > 0 ? [side] : []));
  let from = 0;
  for (const side of sides) {
    starts[side] = Math.max(starts[side] ?? 0, from);
    from = (starts[side] ?? 0) + (counts[side] ?? 0);
  }
  let to = slots;
  for (const side of sides.reverse()) {
    starts[side] = Math.min(starts[side] ?? 0, to - (counts[side] ?? 0));
    to = starts[side] ?? 0;
  }
  return starts;
}

/** The tricks each side has taken this hand, by side. */
export function takenBy(table: Table): number[] {
  const ring = GAMES[table.game].seatRing;
  const taken = Array.from({ length: ring.seats }, () => 0);
  for (const trick of table.tricks) {
    const side = ring.sideOf(trick.winner);
    taken[side] = (taken[side] ?? 0) + 1;
  }
  return taken;
}

/** The slot each of the table's tricks takes, in the order they were taken. */
export function historySlots(table: Table, history: History): number[] {
  const sideOf = GAMES[table.game].seatRing.sideOf;
  const groups = history.groups;
  const starts = groups === null ? null : groupStarts(takenBy(table), groups, history.slots);
  const seen: number[] = [];
  return table.tricks.map((trick) => {
    const side = sideOf(trick.winner);
    const k = seen[side] ?? 0;
    seen[side] = k + 1;
    return starts === null ? teamSlot(history, side, k) : (starts[side] ?? 0) + k;
  });
}

export interface Strip {
  readonly side: number;
  readonly box: Box;
}

/**
 * The strip along each group of a winner's tricks, in that player's colour: under the group upright, beside it (on
 * the score boxes' side) sideways. None where tricks go by team.
 */
export function historyStrips(table: Table, history: History): Strip[] {
  const groups = history.groups;
  if (groups === null) return [];
  const counts = takenBy(table);
  const starts = groupStarts(counts, groups, history.slots);
  const cell = cellSize(history);
  return counts.flatMap((n, side) => {
    if (n === 0) return [];
    const first = cellAt(history, starts[side] ?? 0, 0);
    const last = cellAt(history, (starts[side] ?? 0) + n - 1, 0);
    return [{ side, box: stripAlong(history, first, last, cell) }];
  });
}

function stripAlong(history: History, first: Point, last: Point, cell: { w: number; h: number }): Box {
  const { box } = history;
  if (history.across) {
    const x = first.x - cell.w / 2;
    return { x, y: box.y + box.h + STRIP_GAP, w: last.x + cell.w / 2 - x, h: STRIP };
  }
  const y = first.y - cell.h / 2;
  return { x: box.x - STRIP_GAP - STRIP, y, w: STRIP, h: last.y + cell.h / 2 - y };
}
