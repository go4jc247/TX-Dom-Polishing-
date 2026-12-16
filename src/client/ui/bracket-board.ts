// The tournament's board (John, 2026-12-15: "Think of it as a whole tournament is an area where all the text fits
// … it's unchangeable and you can zoom in and zoom out"): every round laid out once at one size, the rounds still to
// come drawn empty, each knockout table joined to the one its winner goes on to. The screen shows it through a window
// you drag and pinch. Also the window's sums (fit, clamp, zoom about a point, the starting view on your table) and
// what changed since the board was last shown, which the round's end animates (John: the winners light up together,
// then the lines to the next round, then the names land there). Pure: bracket-board-view.ts draws it.

import type { Bracket, Table } from "./bracket.ts";
import { BYE, standings, yourNext } from "./bracket.ts";

/** A line's look: both teams alike before a result, then the winner's and the loser's; an empty place to come. */
export type LineState = "even" | "won" | "lost" | "open" | "bye";

export interface BoardLine {
  readonly name: string;
  readonly score: string;
  readonly state: LineState;
  readonly you: boolean;
}

export interface BoardBox {
  /** `round:table`. */
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly lines: readonly BoardLine[];
  /** Your table still to play. */
  readonly next: boolean;
}

/** A straight piece of a line from a table to the next, lit once the table it leaves has a winner. */
export interface BoardWire {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly lit: boolean;
}

export interface BoardColumn {
  readonly name: string;
  readonly x: number;
  readonly w: number;
}

export interface StandingRow {
  readonly name: string;
  readonly won: number;
  readonly bids: number;
  readonly points: number;
  readonly you: boolean;
}

/** Texas Moon's rotation standings, drawn on the board after the rotation's games. */
export interface BoardStandings {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly rows: readonly StandingRow[];
}

export interface Board {
  readonly width: number;
  readonly height: number;
  readonly columns: readonly BoardColumn[];
  readonly boxes: readonly BoardBox[];
  readonly wires: readonly BoardWire[];
  readonly standings: BoardStandings | null;
}

export const LINE_H = 30;
/** The narrowest table, and the room round a name: padding, border, the score and your star. */
export const BOX_W = 200;
const BOX_ROOM = 70;
/** A generous width of a letter of a name at the board's 15 px bold, so every name fits whole. */
const CHAR_W = 9;
const GAP = 52;
const PAD = 16;
const BOX_GAP = 12;
const HEAD = 34;
const WIRE = 3;
const STANDINGS_W = 260;
export const STANDING_H = 26;

/** One column's places: each slot an entrant, BYE, or null for one not known yet. */
interface Column {
  readonly name: string;
  readonly round: number;
  readonly tables: readonly Slot[];
}

interface Slot {
  readonly who: readonly (number | null)[];
  readonly table: Table | null;
}

const nameOf = (b: Bracket, e: number | null): string => {
  if (e === null) return "";
  if (e === BYE) return "bye";
  return b.entrants[e]?.name ?? "?";
};

const knockoutName = (tables: number): string =>
  tables === 1 ? "Final" : tables === 2 ? "Semifinals" : tables === 4 ? "Quarterfinals" : `Round of ${tables * 2}`;

/** The winner of a slot's table, once known. */
const winnerOf = (s: Slot | undefined): number | null => s?.table?.result?.winner ?? null;

/** Texas 42 and Tennessee 51: the rounds drawn so far, then the rest of the tree, each place its feeders' winner. */
function knockoutColumns(b: Bracket): Column[] {
  const first = b.rounds[0]?.tables.length ?? 1;
  const cols: Column[] = [];
  for (let round = 0, tables = first; tables >= 1; round++, tables /= 2) {
    const drawn = b.rounds[round];
    const before = cols[round - 1];
    const slots: Slot[] = Array.from({ length: tables }, (_, k) => {
      const table = drawn?.tables[k] ?? null;
      if (table !== null) return { who: table.who, table };
      return { who: [winnerOf(before?.tables[2 * k]), winnerOf(before?.tables[2 * k + 1])], table: null };
    });
    cols.push({ name: drawn?.name ?? knockoutName(tables), round, tables: slots });
    if (tables === 1) break;
  }
  return cols;
}

/** Texas Moon: the rotation's games, then the knockout tables drawn, then a final table still to come. */
function moonColumns(b: Bracket): Column[] {
  const cols: Column[] = b.rounds.map((r, round) => ({
    name: r.name,
    round,
    tables: r.tables.map((table) => ({ who: table.who, table })),
  }));
  const last = b.rounds.at(-1);
  const empty = (n: number): Slot[] => Array.from({ length: n }, () => ({ who: [null, null, null], table: null }));
  if (last?.kind === "rotation") {
    if (b.entrants.length >= 18) cols.push({ name: "Knockout tables", round: cols.length, tables: empty(3) });
    cols.push({ name: "Final table", round: cols.length, tables: empty(1) });
  } else if (last !== undefined && last.tables.length > 1) {
    const winners = last.tables.map((t) => t.result?.winner ?? null);
    cols.push({ name: "Final table", round: cols.length, tables: [{ who: winners, table: null }] });
  }
  return cols;
}

/** A place with an entrant in it: alike before a result, then won or lost (in Texas Moon's rotation nobody loses). */
function decided(b: Bracket, slot: Slot, k: number, e: number, knockout: boolean): BoardLine {
  const res = slot.table?.result ?? null;
  const name = nameOf(b, e);
  const you = e === 0;
  if (res === null || slot.table?.who.includes(BYE) === true) return { name, score: "", state: "even", you };
  const score = String(res.scores[k] ?? "");
  if (res.winner === e) return { name, score, state: "won", you };
  return { name, score, state: knockout ? "lost" : "even", you };
}

function lineOf(b: Bracket, slot: Slot, k: number, knockout: boolean): BoardLine {
  const e = slot.who[k] ?? null;
  if (e === null) return { name: "", score: "", state: "open", you: false };
  if (e === BYE) return { name: "bye", score: "", state: "bye", you: false };
  return decided(b, slot, k, e, knockout);
}

const boxH = (lines: number): number => lines * LINE_H + 4;

/** The y of each table in a column: the first column stacked, each later one centred on the tables feeding it. */
function columnYs(col: Column, before: readonly number[] | null, lines: number, tree: boolean): number[] {
  const h = boxH(lines);
  if (before === null || !tree) return col.tables.map((_, k) => HEAD + k * (h + BOX_GAP));
  const per = before.length / col.tables.length;
  return col.tables.map((_, k) => {
    const feeders = before.slice(k * per, (k + 1) * per);
    const mid = feeders.reduce((s, y) => s + y + h / 2, 0) / Math.max(1, feeders.length);
    return mid - h / 2;
  });
}

/** Where a feeder's line leaves it: its winner's line once known, else its middle. */
function exitY(box: BoardBox, slot: Slot): number {
  const winner = winnerOf(slot);
  const at = winner === null ? -1 : slot.who.indexOf(winner);
  return at < 0 ? box.y + box.h / 2 : box.y + 2 + at * LINE_H + LINE_H / 2;
}

/** The lines from a column's tables into the next column's, three pieces each and one into the table. */
function wiresBetween(
  from: readonly BoardBox[],
  slots: readonly Slot[],
  to: readonly BoardBox[],
  round: number,
): BoardWire[] {
  const wires: BoardWire[] = [];
  const per = from.length / Math.max(1, to.length);
  to.forEach((target, k) => {
    const midX = target.x - GAP / 2;
    const inY = target.y + target.h / 2;
    let anyLit = false;
    for (let f = k * per; f < (k + 1) * per; f++) {
      const box = from[f];
      const slot = slots[f];
      if (box === undefined || slot === undefined) continue;
      const lit = winnerOf(slot) !== null;
      anyLit ||= lit;
      const y = exitY(box, slot);
      const key = `${round}:${f}`;
      wires.push({ key: `${key}a`, x: box.x + box.w, y: y - WIRE / 2, w: GAP / 2 + WIRE / 2, h: WIRE, lit });
      const top = Math.min(y, inY);
      wires.push({ key: `${key}b`, x: midX - WIRE / 2, y: top - WIRE / 2, w: WIRE, h: Math.abs(inY - y) + WIRE, lit });
    }
    wires.push({ key: `${round}>${k}`, x: midX, y: inY - WIRE / 2, w: GAP / 2, h: WIRE, lit: anyLit });
  });
  return wires;
}

const standingsOf = (b: Bracket): StandingRow[] =>
  standings(b).map((s) => ({
    name: nameOf(b, s.entrant),
    won: s.won,
    bids: s.bidsMade,
    points: s.points,
    you: s.entrant === 0,
  }));

/** A table wide enough for the longest name in the tournament. */
export const boxWidth = (b: Bracket): number =>
  Math.max(BOX_W, Math.ceil(Math.max(0, ...b.entrants.map((e) => e.name.length)) * CHAR_W) + BOX_ROOM);

/** The board being laid out, column by column. */
interface Laying {
  readonly b: Bracket;
  readonly boxW: number;
  readonly lines: number;
  readonly rotations: number;
  readonly boxes: BoardBox[];
  readonly wires: BoardWire[];
  readonly columns: BoardColumn[];
  x: number;
  before: { readonly boxes: readonly BoardBox[]; readonly col: Column } | null;
  standings: BoardStandings | null;
}

/** One column's tables, joined to the column before when it is part of the tree. */
function layColumn(at: Laying, col: Column, i: number): void {
  const moon = at.b.game === "moon";
  const tree = !moon || i > at.rotations;
  const knockout = !moon || i >= at.rotations;
  const before = tree ? at.before : null;
  const ys = columnYs(col, before === null ? null : before.boxes.map((bx) => bx.y), at.lines, tree);
  const next = yourNext(at.b);
  const made = col.tables.map((slot, k) => ({
    key: `${col.round}:${k}`,
    x: at.x,
    y: ys[k] ?? 0,
    w: at.boxW,
    h: boxH(at.lines),
    lines: Array.from({ length: at.lines }, (_, n) => lineOf(at.b, slot, n, knockout)),
    next: next !== null && next.round === col.round && next.table === k,
  }));
  if (before !== null) at.wires.push(...wiresBetween(before.boxes, before.col.tables, made, col.round));
  at.boxes.push(...made);
  at.columns.push({ name: col.name, x: at.x, w: at.boxW });
  at.before = { boxes: made, col };
  at.x += at.boxW + GAP;
}

/** Texas Moon's standings, as a column of their own after the rotation's games. */
function layStandings(at: Laying): void {
  at.standings = { x: at.x, y: HEAD, w: STANDINGS_W, rows: standingsOf(at.b) };
  at.columns.push({ name: "Standings", x: at.x, w: STANDINGS_W });
  at.x += STANDINGS_W + GAP;
}

/** The whole board for a tournament. */
export function boardOf(b: Bracket): Board {
  const moon = b.game === "moon";
  const cols = moon ? moonColumns(b) : knockoutColumns(b);
  const at: Laying = {
    b,
    boxW: boxWidth(b),
    lines: moon ? 3 : 2,
    rotations: moon ? b.rounds.filter((r) => r.kind === "rotation").length : -1,
    boxes: [],
    wires: [],
    columns: [],
    x: PAD,
    before: null,
    standings: null,
  };
  cols.forEach((col, i) => {
    if (i === at.rotations) layStandings(at);
    layColumn(at, col, i);
  });
  const rows = at.standings?.rows.length ?? 0;
  const bottom = Math.max(...at.boxes.map((bx) => bx.y + bx.h), HEAD + (rows + 1) * STANDING_H + 8);
  const { boxes, wires, columns, standings: table } = at;
  return { width: at.x - GAP + PAD, height: bottom + PAD, columns, boxes, wires, standings: table };
}

/** What the round's end shows coming in: results, lit lines, and names newly in their places. */
export interface Changes {
  readonly results: ReadonlySet<string>;
  readonly wires: ReadonlySet<string>;
  readonly names: ReadonlySet<string>;
}

const lineKey = (box: BoardBox, k: number): string => `${box.key}.${k}`;

/** What changed from one board to the next; nothing when there is no board before. */
export function changesOf(before: Board | null, now: Board): Changes {
  const results = new Set<string>();
  const names = new Set<string>();
  const wires = new Set<string>();
  if (before === null) return { results, wires, names };
  const old = new Map<string, BoardLine>();
  for (const box of before.boxes) box.lines.forEach((l, k) => old.set(lineKey(box, k), l));
  for (const box of now.boxes)
    box.lines.forEach((l, k) => {
      const was = old.get(lineKey(box, k));
      const decided = l.state === "won" || l.state === "lost";
      if (decided && was !== undefined && was.state !== l.state) results.add(lineKey(box, k));
      if (l.name !== "" && was !== undefined && was.name === "") names.add(lineKey(box, k));
    });
  const lit = new Set(before.wires.filter((w) => w.lit).map((w) => w.key));
  for (const w of now.wires) if (w.lit && !lit.has(w.key)) wires.add(w.key);
  return { results, wires, names };
}

export const isQuiet = (c: Changes): boolean => c.results.size + c.wires.size + c.names.size === 0;

/** The window onto the board: a board point p shows at p × scale + (x, y). */
export interface View {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

/** A point in the window. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly w: number;
  readonly h: number;
}

export const MAX_SCALE = 2.5;

/** The scale the whole board fits at, never above its own size. */
export const fitScale = (board: Board, port: Size): number => Math.min(1, port.w / board.width, port.h / board.height);

/** Zoomed no further out than the whole board, nor in past MAX_SCALE; a board narrower than the window centred. */
export function clampView(v: View, board: Board, port: Size): View {
  const scale = Math.min(MAX_SCALE, Math.max(fitScale(board, port), v.scale));
  const axis = (at: number, length: number, room: number): number =>
    length * scale <= room ? (room - length * scale) / 2 : Math.min(0, Math.max(room - length * scale, at));
  return { scale, x: axis(v.x, board.width, port.w), y: axis(v.y, board.height, port.h) };
}

/** Zoomed by `factor` about a window point, which stays where it is. */
export function zoomAt(v: View, factor: number, point: Point, board: Board, port: Size): View {
  const { x: px, y: py } = point;
  const scale = Math.min(MAX_SCALE, Math.max(fitScale(board, port), v.scale * factor));
  const k = scale / v.scale;
  return clampView({ scale, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, board, port);
}

/** Moved by (dx, dy) window pixels. */
export const panBy = (v: View, dx: number, dy: number, board: Board, port: Size): View =>
  clampView({ ...v, x: v.x + dx, y: v.y + dy }, board, port);

/** A part of the board, in board pixels. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Room left round a part of the board the camera frames. */
const FRAME_MARGIN = 24;

/** The smallest part of the board holding every one of `boxes`; null for none. */
export function rectOf(boxes: readonly BoardBox[]): Rect | null {
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  return { x, y, w: right - x, h: bottom - y };
}

/** The view framing `rect` whole, centred, never past full size nor smaller than the whole board. */
export function viewOn(rect: Rect, board: Board, port: Size): View {
  const fit = Math.min(port.w / (rect.w + 2 * FRAME_MARGIN), port.h / (rect.h + 2 * FRAME_MARGIN));
  const scale = Math.max(fitScale(board, port), Math.min(1, fit));
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  return clampView({ scale, x: port.w / 2 - cx * scale, y: port.h / 2 - cy * scale }, board, port);
}

/** The whole tree, the wide shot a board opens on. */
export const wideView = (board: Board, port: Size): View => clampView({ scale: 0, x: 0, y: 0 }, board, port);

/** The tables a round's end changes, and the tables their winners go on to: what the camera frames while it plays. */
export function changedRect(board: Board, changes: Changes): Rect | null {
  const touched = (box: BoardBox): boolean =>
    box.lines.some((_, k) => changes.results.has(`${box.key}.${k}`) || changes.names.has(`${box.key}.${k}`));
  return rectOf(board.boxes.filter(touched));
}

/**
 * The table the camera settles on: your next table, else (you're out) the first table still being played, else your
 * last table, else the last on the board (the final once it is played).
 */
export function focusBox(board: Board): BoardBox | undefined {
  const playing = (bx: BoardBox): boolean => bx.lines.every((l) => l.state === "even");
  const yours = (bx: BoardBox): boolean => bx.lines.some((l) => l.you);
  return (
    board.boxes.find((bx) => bx.next) ?? board.boxes.find(playing) ?? board.boxes.findLast(yours) ?? board.boxes.at(-1)
  );
}

const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * The camera part-way, `t` from 0 to 1, from one view to another: eased, zooming at an even pace (by the scale's
 * ratio), and moving the point at the window's middle straight across the board.
 */
export function between(from: View, to: View, t: number, port: Size): View {
  const e = easeInOut(Math.min(1, Math.max(0, t)));
  const scale = from.scale * (to.scale / from.scale) ** e;
  const mid = (v: View, axis: "x" | "y", length: number): number => (length / 2 - v[axis]) / v.scale;
  const cx = mid(from, "x", port.w) + (mid(to, "x", port.w) - mid(from, "x", port.w)) * e;
  const cy = mid(from, "y", port.h) + (mid(to, "y", port.h) - mid(from, "y", port.h)) * e;
  return { scale, x: port.w / 2 - cx * scale, y: port.h / 2 - cy * scale };
}

/**
 * The view the camera settles on: the table that matters (focusBox) and most of the next round's across the window,
 * never past full size nor smaller than the whole board; tables above and below may be cut off.
 */
export function startView(board: Board, port: Size): View {
  const boxW = board.boxes[0]?.w ?? BOX_W;
  const across = port.w / (1.6 * boxW + GAP);
  const scale = Math.max(fitScale(board, port), Math.min(1, across));
  const mine = focusBox(board);
  if (mine === undefined) return clampView({ scale, x: 0, y: 0 }, board, port);
  const cx = mine.x + mine.w / 2;
  const cy = mine.y + mine.h / 2;
  return clampView({ scale, x: port.w / 2 - cx * scale, y: port.h / 2 - cy * scale }, board, port);
}
