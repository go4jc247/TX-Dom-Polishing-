// Tennessee 51's table: a hexagon with flat top and bottom edges (docs/PLAN-TN51-MOON.md, Layouts), fitted into the
// frame (frame.ts) between the top of the table and your hand. The five other seats' rows lie along its five upper
// edges, each turned to face the middle, their outer ends on the edge; each seat's tag sits just inside its row, and
// the six played tiles lie round the LEAD box at the hexagon's centre. Upright the hexagon is regular and centred;
// sideways its top and bottom edges may grow to use the width, its corners staying 60 degrees, and it may sit to the
// right to keep clear of the menu, and the top seat's row (your partner's) lies half off the top of the screen, enough
// to count its tiles, so the middle has more room (John, 2026-12-09); shown face up it comes down into full view, over
// its tag but clear of the middle. Places: 0 you (bottom, the frame's hand), 1 lower left, 2 upper left, 3 top, 4 upper
// right, 5 lower right; place p's tiles are turned 60p degrees, their backs toward the seat.

import type { Box, Corner, Found, LeadSize, Point, Row, TablePart, TableRoom, TagSpot } from "./frame.ts";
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
import type { Polygon } from "./polygons.ts";
import { bounds, boxCorners, near, rowShape, turnedBox } from "./polygons.ts";

/**
 * The played tiles are never smaller than this while the seats' rows can shrink instead, so their pips stay readable
 * on a phone; six rows round a phone's hexagon leave them less room than that.
 */
const READABLE = 0.4;
/** Sideways, as big as John's game's played tiles (as wide as its bid boxes, about 55px on a phone). */
const SIDE_READABLE = 0.49;

function readableIn(room: TableRoom): number {
  return room.menu === null ? READABLE : SIDE_READABLE;
}
/**
 * Your tag may be this wide; the other seats' tags, which sit between the rows and the middle, only as wide as a short
 * name (a longer one is cut short with an ellipsis).
 */
const WIDE_TAG = 140;
const SEAT_TAG = 56;
/**
 * A bid lies in its seat's cutout, the tile's box; one too long for it at its smallest writing ("2x Low") widens past
 * it. The middle keeps room for a bid this wide, centred on its spot, and no wider than LABEL_W.
 */
const LABEL_MIN = 48;
const LABEL_W = 80;
/** Sideways, the stretched top edges tried, as shares of the width a regular hexagon leaves, widest first. */
const STRETCHES = [1, 0.875, 0.75, 0.625, 0.5, 0.375, 0.25, 0.125, 0];
const ROOT3 = Math.sqrt(3);
const ROUNDING = 1e-6;
/** A size step no finer than the search's own, for asking whether a room beats the best so far. */
const STEP = 0.003;
const PLACES = [0, 1, 2, 3, 4, 5] as const;
/** The other seats' places, whose rows lie on the hexagon's upper edges. */
const OTHERS = PLACES.slice(1);
/** Your partner's place, across from you on the top edge. */
const ACROSS = 3;

/** The hexagon: its centre, half its height, and how much longer than a regular hexagon's its top edge is, each side. */
interface Hexagon {
  readonly cx: number;
  readonly cy: number;
  readonly apothem: number;
  readonly stretch: number;
}

/**
 * Where the hexagon may go: how much its top edge grows each side, how far right of the middle it sits, and how far
 * down it reaches (its floor).
 */
interface Placing {
  readonly stretch: number;
  readonly shift: number;
  readonly floor: number;
}

/** The frame, with the trump marker in one of its corners and the hexagon's placing. */
interface Room extends TableRoom {
  readonly trump: Corner;
  readonly placing: Placing;
}

/** The table at one size of the seats' rows and of the played tiles. */
interface Hex {
  readonly scale: number;
  /** How far above the table's top the hexagon's top edge is: sideways, the margin and half the top row's depth. */
  readonly lift: number;
  readonly played: number;
  readonly hexagon: Hexagon;
  readonly size: LeadSize;
  /** The other seats' rows (places 1 to 5). */
  readonly rows: readonly Row[];
  readonly lead: Box;
  readonly spots: readonly Point[];
  readonly tags: readonly TagSpot[];
  /** The room each bid's writing may take, centred on its spot. */
  readonly labels: readonly Box[];
}

function labelBox(spot: Point, w: number): Box {
  return { x: spot.x - w / 2, y: spot.y - TAG_H / 2, w, h: TAG_H };
}

/** Place p's direction out from the middle, toward the seat: down for you, up for the top seat. */
function outward(place: number): Point {
  const angle = (place * Math.PI) / 3;
  return { x: -Math.sin(angle), y: Math.cos(angle) };
}

/** The midpoint of the edge place p sits at, and that edge's length. */
function edge(hex: Hexagon, place: number): { readonly mid: Point; readonly length: number } {
  const n = outward(place);
  const level = Math.abs(n.x) < 1e-9;
  return {
    mid: { x: hex.cx + n.x * hex.apothem + (level ? 0 : Math.sign(n.x) * hex.stretch), y: hex.cy + n.y * hex.apothem },
    length: level ? 2 * (hex.apothem / ROOT3 + hex.stretch) : (2 * hex.apothem) / ROOT3,
  };
}

/** Place p's row of tiles at a scale: standing across its edge, their outer ends on it, running along it. */
function rowAt(hex: Hexagon, place: number, scale: number): Row {
  const n = outward(place);
  const { mid } = edge(hex, place);
  const depth = TILE_H * scale;
  const rot = 60 * place;
  const step = PITCH * TILE_W * scale;
  const angle = (rot * Math.PI) / 180;
  return {
    x: mid.x - (n.x * depth) / 2,
    y: mid.y - (n.y * depth) / 2,
    dx: step * Math.cos(angle),
    dy: step * Math.sin(angle),
    rot,
    scale,
  };
}

/**
 * How far your partner's row (the top one) is raised off the screen at a scale where the hexagon reaches the top:
 * sideways half its depth, enough left to count its tiles; upright not at all.
 */
function liftAt(room: TableRoom, scale: number): number {
  return room.menu === null ? 0 : (TILE_H * scale) / 2;
}

/** Where the hexagon's top edge is: sideways at the very top of the safe area, upright the table's top. */
function topOf(room: TableRoom): number {
  return room.menu === null ? room.top : room.area.y;
}

/** Sideways, the floors tried, as shares of the way from a gap above your hand down to the bottom margin. */
const FLOORS = [0, 0.25, 0.5, 0.75, 1];

/**
 * How far down the hexagon may reach: upright to a gap above your hand; sideways each floor from there down to the
 * bottom margin, so the lower seats' rows may run down beside your hand, as in John's game (2026-12-09), your hand
 * keeping clear of them.
 */
function floorsOf(room: TableRoom): number[] {
  const above = room.handTop - GAP;
  if (room.menu === null) return [above];
  const bottom = room.area.y + room.area.h - room.margin;
  return FLOORS.map((share) => above + share * (bottom - above));
}

/**
 * Across what the rows spread: upright the area inside its margins; sideways the wide table (frame.ts), to the screen's
 * left margin, centred on your hand.
 */
function spanOf(room: TableRoom): Box {
  const { area, margin } = room;
  return room.menu === null ? { ...area, x: area.x + margin, w: area.w - 2 * margin } : room.wide;
}

/** The tallest regular hexagon the room holds: from its top to `floor`, unless the width is less. */
function apothemIn(room: TableRoom, floor: number): number {
  return Math.min((floor - topOf(room)) / 2, (spanOf(room).w * ROOT3) / 4);
}

function hexagonIn(room: Room): Hexagon {
  const { placing } = room;
  const span = spanOf(room);
  const cy = (topOf(room) + placing.floor) / 2;
  const apothem = apothemIn(room, placing.floor);
  return { cx: span.x + span.w / 2 + placing.shift, cy, apothem, stretch: placing.stretch };
}

/**
 * The placings to try, best first: upright only the regular hexagon, centred; sideways each stretch the width a
 * regular hexagon leaves allows, centred, then pushed right by what is left.
 */
function placings(room: TableRoom): Placing[] {
  return floorsOf(room).flatMap((floor) => {
    if (room.menu === null) return [{ stretch: 0, shift: 0, floor }];
    // Centred on your hand always (John: everyone's tiles centred on the middle), so never pushed aside.
    const spare = Math.max(0, spanOf(room).w - (4 * apothemIn(room, floor)) / ROOT3);
    return STRETCHES.map((share) => ({ stretch: (share * spare) / 2, shift: 0, floor }));
  });
}

/**
 * The played tiles' spots round the LEAD box, and how far the side ones with their bid labels reach from its centre:
 * out to the side, and up or down.
 */
interface Spread {
  readonly spots: readonly Point[];
  readonly aside: number;
  readonly band: number;
}

/**
 * Played tiles round the LEAD box: yours below, the top seat's above, the others' two to a side, lower and upper,
 * each far enough out for its bid label too.
 */
function spread(hex: Hexagon, size: LeadSize, played: number, labelW: number): Spread {
  const { cx, cy } = hex;
  const halfW = Math.max(TILE_H * played, labelW) / 2;
  const halfH = Math.max((TILE_W / 2) * played, TAG_H / 2);
  const beside = size.leadW / 2 + 4 + halfW;
  const pair = halfH + 1;
  return {
    spots: [
      { x: cx, y: cy + size.across },
      { x: cx - beside, y: cy + pair },
      { x: cx - beside, y: cy - pair },
      { x: cx, y: cy - size.across },
      { x: cx + beside, y: cy - pair },
      { x: cx + beside, y: cy + pair },
    ],
    aside: beside + halfW,
    band: pair + halfH,
  };
}

/**
 * A slanted seat's tag, slid along its row away from the middle line as far as the played tiles and bids beside LEAD
 * need to clear it, and never past the middle of the row's end tile; not at all when it is clear of them to the side.
 */
function slid(at: Point, place: number, hex: Hexagon, middle: Spread, limit: number): Point {
  if (Math.abs(at.x - hex.cx) - SEAT_TAG / 2 >= middle.aside + GAP) return at;
  const need = middle.band + GAP + 1 + TAG_H / 2 - Math.abs(at.y - hex.cy);
  if (need <= 0) return at;
  const angle = (place * Math.PI) / 3;
  const along = { x: Math.cos(angle), y: Math.sin(angle) };
  const away = Math.sign(along.y * outward(place).y);
  const slide = Math.min(need / Math.abs(along.y), limit);
  return { x: at.x + away * along.x * slide, y: at.y + away * along.y * slide };
}

/**
 * A seat's tag just inside its row (yours just inside the bottom edge), centred on it, or for a slanted seat as near
 * that as the middle lets it be.
 */
function tagFor(hex: Hexagon, place: number, row: Row | null, middle: Spread, tricks: number): TagSpot {
  const n = outward(place);
  const level = place === 0 || place === 3;
  const maxW = place === 0 ? WIDE_TAG : SEAT_TAG;
  const reach = (maxW / 2) * Math.abs(n.x) + (TAG_H / 2) * Math.abs(n.y);
  // A pixel more than the gap, so rounding never brings the tag near its row.
  const inset = (row === null ? 0 : TILE_H * row.scale) + GAP + 1 + reach;
  const { mid } = edge(hex, place);
  const at = { x: mid.x - n.x * inset, y: mid.y - n.y * inset };
  const limit = row === null ? 0 : (rowLength(row.scale, tricks) - TILE_W * row.scale) / 2;
  const { x, y } = level ? at : slid(at, place, hex, middle, limit);
  return { x, y, minW: SEAT_TAG, maxW, align: "middle" };
}

/** Sideways your tag sits just above your hand, as in John's game, not on the hexagon's bottom edge. */
function yourTag(room: TableRoom): TagSpot {
  return { x: room.hand.x, y: room.handTop - GAP - 1 - TAG_H / 2, minW: SEAT_TAG, maxW: WIDE_TAG, align: "middle" };
}

function build(scale: number, played: number, room: Room): Hex {
  const hexagon = hexagonIn(room);
  // Only a hexagon reaching the top of the screen pushes the top row half off it; a roomier one keeps it in view.
  const lift = hexagon.cy - hexagon.apothem <= topOf(room) + ROUNDING ? liftAt(room, scale) : 0;
  const size = leadAt(played);
  const labelW = Math.max(LABEL_MIN, Math.min(LABEL_W, TILE_H * played));
  const middle = spread(hexagon, size, played, labelW);
  const raised = (p: Point, place: number): number => (place === ACROSS ? p.y - lift : p.y);
  const rows = OTHERS.map((place) => {
    const row = rowAt(hexagon, place, scale);
    return { ...row, y: raised(row, place) };
  });
  return {
    scale,
    lift,
    played,
    hexagon,
    size,
    rows,
    lead: { x: hexagon.cx - size.leadW / 2, y: hexagon.cy - size.leadH / 2, w: size.leadW, h: size.leadH },
    spots: middle.spots,
    tags: PLACES.map((place) => {
      if (place === 0 && room.menu !== null) return yourTag(room);
      const tag = tagFor(hexagon, place, rows[place - 1] ?? null, middle, room.tricks);
      return { ...tag, y: raised(tag, place) };
    }),
    labels: middle.spots.map((spot) => labelBox(spot, labelW)),
  };
}

/** Whether a box lies inside another, give or take a turn's rounding (a row's ends lie on the hexagon's edges). */
function within(inner: Box, outer: Box): boolean {
  return (
    inner.x >= outer.x - ROUNDING &&
    inner.y >= outer.y - ROUNDING &&
    inner.x + inner.w <= outer.x + outer.w + ROUNDING &&
    inner.y + inner.h <= outer.y + outer.h + ROUNDING
  );
}

function overlapping(shapes: readonly Polygon[]): boolean {
  return shapes.some((a, i) => shapes.slice(i + 1).some((b) => near(a, b, -ROUNDING)));
}

/**
 * The middle: the LEAD box, the played tiles and the bids' room at their spots. They sit close by design, but no played
 * tile covers the LEAD box or another, and no bid's room covers it or another's (a tile played on a bid covers it).
 */
function middleOf(hex: Hex): { readonly shapes: Polygon[]; readonly ok: boolean } {
  const lead = boxCorners(hex.lead);
  const tiles = hex.spots.map((spot) => turnedBox(spot, TILE_H * hex.played, TILE_W * hex.played, 0));
  const labels = hex.labels.map(boxCorners);
  return { shapes: [lead, ...tiles, ...labels], ok: !overlapping([lead, ...tiles]) && !overlapping([lead, ...labels]) };
}

/** Your partner's row once shown face up: brought down by the lift, into full view at the table's top. */
function shownAcross(hex: Hex): Row {
  const row = hex.rows[ACROSS - 1];
  if (row === undefined) throw new Error("no row across");
  return { ...row, y: row.y + hex.lift };
}

/** Whether every shape lies in the table, the top row allowed up off it by its lift. */
function inTable(hex: Hex, room: Room, rows: readonly Polygon[], others: readonly Polygon[]): boolean {
  const top = topOf(room);
  const floor = Math.max(room.placing.floor, room.menu === null ? 0 : room.handTop);
  const table: Box = { x: room.area.x, y: top, w: room.area.w, h: floor - top };
  // The rows may spread wider than the safe area sideways (into a notch's margin); the tags and the middle may not.
  const span = room.menu === null ? table : { ...table, x: room.wide.x, w: room.wide.w };
  const lifted: Box = { ...span, y: span.y - hex.lift, h: span.h + hex.lift };
  return (
    rows.every((shape, i) => within(bounds(shape), i === ACROSS - 1 ? lifted : span)) &&
    others.every((shape) => within(bounds(shape), table))
  );
}

/** Whether the partner's row, come down into view, keeps clear of the middle, the other rows and the menu. */
function shownClear(hex: Hex, room: Room, rows: readonly Polygon[], middle: readonly Polygon[]): boolean {
  if (hex.lift === 0) return true;
  const shown = rowShape(shownAcross(hex), room.tricks);
  const others = [...rows.filter((_, i) => i !== ACROSS - 1), ...middle, ...(room.menu ? [boxCorners(room.menu)] : [])];
  return !others.some((shape) => near(shown, shape, GAP));
}

/**
 * Sideways the trick sits high enough over your hand for the lay-down bar in one thin line between them (card.ts),
 * over your tag (John, 2026-12-13: "move the whole center up ... make sure that this doesn't cover up any dominoes").
 */
const BAR_LINE_ROOM = 46;

function barRoomUnder(middle: readonly Polygon[], room: Room): boolean {
  if (room.menu === null) return true;
  const bottom = Math.max(
    ...middle.map((shape) => {
      const box = bounds(shape);
      return box.y + box.h;
    }),
  );
  return room.handTop - bottom >= BAR_LINE_ROOM + 2 * GAP;
}

/**
 * Whether the table fits: every row no longer than its edge, the middle apart within itself, everything inside the
 * table's part of the screen (the top row may reach up off it, sideways), no two groups near each other (each row,
 * each tag, the middle, the trump marker, your hand and, sideways, the menu), and the top row come down clear too.
 */
function fits(hex: Hex, room: Room): boolean {
  const length = rowLength(hex.scale, room.tricks);
  if (OTHERS.some((place) => edge(hex.hexagon, place).length < length)) return false;
  const middle = middleOf(hex);
  if (!middle.ok) return false;
  const rows = hex.rows.map((row) => rowShape(row, room.tricks));
  const tags = hex.tags.map((tag) => boxCorners(tagBox(tag)));
  if (!inTable(hex, room, rows, [...tags, ...middle.shapes])) return false;
  if (!barRoomUnder(middle.shapes, room)) return false;
  if (!shownClear(hex, room, rows, middle.shapes)) return false;
  const seats = [...rows.map((row) => [row]), ...tags.map((tag) => [tag]), middle.shapes];
  const fixed = [room.trump(hex.size.leadW), room.handBox, ...(room.menu === null ? [] : [room.menu])];
  const all = [...seats, ...fixed.map((box) => [boxCorners(box)])];
  return !all.some((group, i) =>
    all.slice(i + 1).some((other) => group.some((a) => other.some((b) => near(a, b, GAP)))),
  );
}

/**
 * The biggest table that fits: the rows as big as they can be with the played tiles at their size, or at least
 * readable; failing that, the played tiles as big as they can be beside the smallest rows; failing that, the smallest
 * table, cramped.
 */
function biggest(room: Room): Found<Hex> {
  const fitting = (hex: Hex): boolean => fits(hex, room);
  const least = readableIn(room);
  const readable = biggestFitting((s) => build(s, Math.max(s, least), room), fitting, MIN_OPPONENT, MAX_OPPONENT);
  if (readable.ok) return readable;
  return biggestFitting((p) => build(MIN_OPPONENT, p, room), fitting, MIN_OPPONENT, least);
}

/** Whether `b` is a better fit than `a`: it fits where `a` doesn't, or has bigger rows, or bigger played tiles. */
function better(a: Found<Hex>, b: Found<Hex>): boolean {
  if (a.ok !== b.ok) return b.ok;
  if (b.table.scale !== a.table.scale) return b.table.scale > a.table.scale;
  return b.table.played > a.table.played;
}

/**
 * Whether a room might give a better table than `best`: whether a table a step bigger than best's fits in it. Most
 * rooms don't, and are passed over without a search.
 */
function couldBeat(room: Room, best: Found<Hex>): boolean {
  if (!best.ok) return true;
  const { scale, played } = best.table;
  const least = readableIn(room);
  const readable = played === Math.max(scale, least);
  const bigger = readable
    ? build(scale + STEP, Math.max(scale + STEP, least), room)
    : build(scale, played + STEP, room);
  return fits(bigger, room);
}

/**
 * The hexagon, for the trump corner and placing that let it be biggest (the first on a tie: the top-left corner, the
 * widest stretch, centred).
 */
export function fitHex(room: TableRoom): TablePart {
  // Sideways the trump marker goes beside your hand first, out of the busy top corner (John, 2026-12-09).
  const corners = room.menu === null ? room.corners : [...room.corners].reverse();
  const rooms = corners.flatMap((trump) => placings(room).map((placing): Room => ({ ...room, trump, placing })));
  const first = rooms[0];
  if (first === undefined) throw new Error("no trump corner to try");
  let best = { room: first, ...biggest(first) };
  for (const next of rooms.slice(1)) {
    if (!couldBeat(next, best)) continue;
    const found = { room: next, ...biggest(next) };
    if (better(best, found)) best = found;
  }
  const { table: hex } = best;
  const { trump } = best.room;
  const rows = [room.hand, ...hex.rows];
  return {
    rows,
    shownRows: hex.lift === 0 ? rows : rows.map((row, place) => (place === ACROSS ? shownAcross(hex) : row)),
    spots: hex.spots,
    played: hex.played,
    tags: hex.tags,
    lead: hex.lead,
    trump: trump(hex.size.leadW),
    trumpScale: trumpScale(hex.size.leadW),
    widow: null,
  };
}
