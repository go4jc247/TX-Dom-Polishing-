// Texas 42's table: the v13 cross (docs/OLD-LOOK.md), fitted into the frame (frame.ts). Your partner's row along the
// top, the two opponents' columns at the left and right edges, centred on the play line, and the four played tiles
// round the LEAD box in the middle; your hand is the frame's. Places: 0 you (bottom), 1 left, 2 partner (top), 3 right.
// Texas Moon's table is the same cross with its widow along the top instead of a partner (moon.ts): what lies along
// the top is the cross's head.

import type { Box, Corner, LeadSize, Point, TablePart, TableRoom, TagSpot } from "./frame.ts";
import {
  biggestFitting,
  GAP,
  leadAt,
  MAX_OPPONENT,
  MIN_OPPONENT,
  PITCH,
  rowLength,
  TAG_H,
  tagBox,
  TILE_H,
  TILE_W,
  trumpScale,
} from "./frame.ts";

const SIDE_TAG = 44;
const WIDE_TAG = 140;
const TAG_MIN = 56;

/** The sizes the cross is built from, for an opponent scale. */
interface Sizes extends LeadSize {
  readonly scale: number;
  /** An opponent's full row of tiles, end to end. */
  readonly row: number;
}

function sizes(scale: number, tricks: number): Sizes {
  return { scale, ...leadAt(scale), row: rowLength(scale, tricks) };
}

/**
 * What lies along the top of the cross: its box's size at the cross's sizes, and whether it is a seat (a played tile
 * above LEAD, and a tag between the two).
 */
export interface Head {
  readonly size: (sizes: Sizes) => { readonly w: number; readonly h: number };
  readonly seated: boolean;
}

/** Texas 42's head: your partner's row of tiles, lying across the top. */
const PARTNER: Head = { size: (size) => ({ w: size.row, h: TILE_H * size.scale }), seated: true };

/** The frame, with the trump marker in one of its corners and the boxes no part of the cross may come near. */
interface Room extends TableRoom {
  readonly trump: Corner;
  /** Sideways the menu. */
  readonly blockers: readonly Box[];
  readonly head: Head;
}

/** The cross at one opponent scale. */
export interface Cross {
  readonly size: Sizes;
  readonly playY: number;
  /** The middle of the side columns: halfway between the head and your hand, wherever the trick sits. */
  readonly columnMid: number;
  readonly rowBottom: number;
  readonly columns: readonly [Box, Box];
  /** The head's box, centred along the top. */
  readonly partner: Box;
  readonly lead: Box;
  readonly spots: readonly [Point, Point, Point, Point];
  readonly tags: readonly [TagSpot, TagSpot, TagSpot, TagSpot];
}

/** A tag that may be `maxW` wide, at least TAG_MIN (or all of `maxW` when that is less). */
function tagSpot(x: number, y: number, maxW: number, align: TagSpot["align"]): TagSpot {
  return { x, y, minW: Math.min(TAG_MIN, maxW), maxW, align };
}

/**
 * The room Texas Moon's trick leaves between your played tile and your tag for the lay-down bar (card.ts): 34px
 * buttons and 6px padding over and under (screens.css .panel.bar); a raised trick leaves a little more.
 */
const BAR_ROOM = 46;
const RAISED_ROOM = BAR_ROOM + 4;

/** Where the trick's centre goes, and whether your tag drops to just over your hand to make room under it. */
interface PlayLine {
  readonly y: number;
  readonly tagLow: boolean;
}

/**
 * The play line: halfway between the head and your hand. With a head that is no seat (Texas Moon's widow) nothing is
 * played under it, so where that leaves no room for the lay-down bar between your played tile and your tag, your tag
 * drops to just over your hand and the trick rises toward the head as far as it needs, at most to just under it
 * (John, 2026-12-12: "move the center up if needed"). The side columns stay centred.
 */
function playLine(size: Sizes, room: Room, rowBottom: number, raise: boolean): PlayLine {
  const centred = (rowBottom + room.handTop) / 2;
  const played = size.across + (TILE_W / 2) * size.scale;
  const halfwayRoom = (room.handTop - centred - played) / 2 - TAG_H / 2 - 2 * GAP;
  if (room.head.seated) {
    // Sideways the bar goes over your tag in one thin line (card.ts): the trick rises as far as that needs, at most to
    // just under your partner's row (John, 2026-12-13: "move the whole center up").
    const under = room.handTop - centred - played - 2 * GAP;
    if (!raise || room.menu === null || under >= BAR_ROOM) return { y: centred, tagLow: false };
    const raised = room.handTop - played - 2 * GAP - BAR_ROOM;
    return { y: Math.max(rowBottom + TAG_H + 2 * GAP + played, Math.min(centred, raised)), tagLow: false };
  }
  if (halfwayRoom >= BAR_ROOM) return { y: centred, tagLow: false };
  const raised = room.handTop - (played + 3 * GAP + RAISED_ROOM + TAG_H);
  return { y: Math.max(rowBottom + GAP + size.leadH / 2, Math.min(centred, raised)), tagLow: true };
}

function build(size: Sizes, room: Room, raise = true): Cross {
  const { area, top, margin } = room;
  const head = room.head.size(size);
  const cx = area.x + area.w / 2;
  const rowBottom = top + head.h;
  const line = playLine(size, room, rowBottom, raise);
  const playY = line.y;
  const columnMid = (rowBottom + room.handTop) / 2;
  const columnW = TILE_H * size.scale;
  const columnY = columnMid - size.row / 2;
  const columns: [Box, Box] = [
    { x: area.x + margin, y: columnY, w: columnW, h: size.row },
    { x: area.x + area.w - margin - columnW, y: columnY, w: columnW, h: size.row },
  ];
  const spots: readonly [Point, Point, Point, Point] = [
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
    columnMid,
    rowBottom,
    columns,
    partner: { x: cx - head.w / 2, y: top, w: head.w, h: head.h },
    lead: { x: cx - size.leadW / 2, y: playY - size.leadH / 2, w: size.leadW, h: size.leadH },
    spots,
    tags: [
      tagSpot(
        cx,
        line.tagLow ? room.handTop - GAP - TAG_H / 2 : (spots[0].y + flat + room.handTop) / 2,
        WIDE_TAG,
        "middle",
      ),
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

/** The places at the cross: all four with a seated head, else all but the top's. */
function seatedAt<T>(values: readonly T[], head: Head): T[] {
  return head.seated ? [...values] : values.filter((_, place) => place !== 2);
}

/**
 * Whether the cross fits: room for every tag at its widest, the columns between the top and your hand and clear of
 * the head and the wide tags, the trump marker clear of your hand, and no part of the cross near the trump marker or
 * a blocker. A head that is no seat needs no tag or played tile under it, but the same room: below LEAD it is your
 * tag's.
 */
function fits(cross: Cross, room: Room): boolean {
  const { size, columns } = cross;
  const flat = (TILE_W / 2) * size.scale;
  // The room for the tag across from yours: under the head when it is a seat, else over your hand, yours.
  const acrossRoom = room.head.seated
    ? cross.playY - size.across - flat - cross.rowBottom
    : room.handTop - (cross.spots[0].y + flat);
  const boxes = cross.tags.map((t) => tagBox(t));
  const tags = seatedAt(boxes, room.head);
  const wideTags = (room.head.seated ? [boxes[0], boxes[2]] : [boxes[0]]).filter((t) => t !== undefined);
  const parts = [...columns, cross.partner, cross.lead, ...seatedAt(playedBoxes(cross), room.head), ...tags];
  const trump = room.trump(size.leadW);
  const blockers = [...room.blockers, trump];
  return (
    cross.tags[1].maxW >= SIDE_TAG &&
    acrossRoom >= TAG_H + 2 * GAP &&
    columns[0].y >= room.top &&
    columns[0].y + columns[0].h <= room.handTop - GAP &&
    !near(trump, room.handBox) &&
    !columns.some((column) => near(column, cross.partner) || wideTags.some((t) => near(column, t))) &&
    !parts.some((part) => blockers.some((b) => near(part, b)))
  );
}

/** The biggest cross that fits, by its opponent scale, and whether it fits at all. */
function biggest(room: Room): { readonly cross: Cross; readonly ok: boolean } {
  // A trick raised for the lay-down bar never costs the table its size: where the raised one doesn't fit, it stays.
  const at = (s: number): Cross => {
    const raised = build(sizes(s, room.tricks), room);
    return fits(raised, room) ? raised : build(sizes(s, room.tricks), room, false);
  };
  const { table, ok } = biggestFitting(at, (cross) => fits(cross, room), MIN_OPPONENT, MAX_OPPONENT);
  return { cross: table, ok };
}

/**
 * The cross with `head` along its top, for the trump corner that lets it be biggest (the first on a tie, and one where
 * it fits before one where it doesn't), as a table of four places: place 2 is the head's. Sideways the menu is on the
 * table, the head rises to the top beside it, and nothing comes near it.
 */
export function fitCrossWith(room: TableRoom, head: Head): { readonly part: TablePart; readonly cross: Cross } {
  const blockers = room.menu === null ? [] : [room.menu];
  const options = room.corners.map((trump) => ({ trump, ...biggest({ ...room, trump, blockers, head }) }));
  const better = (a: (typeof options)[number], b: (typeof options)[number]): boolean =>
    b.ok && (!a.ok || b.cross.size.scale > a.cross.size.scale);
  const best = options.reduce((a, b) => (better(a, b) ? b : a));
  const { cross, trump } = best;
  const { size, columns } = cross;
  const { area, top } = room;
  const step = PITCH * TILE_W * size.scale;
  const rows = [
    room.hand,
    { x: columns[0].x + columns[0].w / 2, y: cross.columnMid, dx: 0, dy: step, rot: 270, scale: size.scale },
    { x: area.x + area.w / 2, y: top + (TILE_H / 2) * size.scale, dx: -step, dy: 0, rot: 180, scale: size.scale },
    { x: columns[1].x + columns[1].w / 2, y: cross.columnMid, dx: 0, dy: -step, rot: 90, scale: size.scale },
  ];
  const part: TablePart = {
    rows,
    shownRows: rows,
    spots: cross.spots,
    played: size.scale,
    tags: cross.tags,
    lead: cross.lead,
    trump: trump(size.leadW),
    trumpScale: trumpScale(size.leadW),
    widow: null,
  };
  return { part, cross };
}

/** Texas 42's cross: your partner's row along the top. */
export function fitCross(room: TableRoom): TablePart {
  return fitCrossWith(room, PARTNER).part;
}
