// The choice card's box (panel-view.ts says what is on it): sized to the screen, centred in the open middle of the
// table and shrunk until it fits there; a bid card keeps beside the bid labels. Its rows of buttons at the foot stay
// pinned in view while the parts above them scroll, when it is taller than its room (D5).

import { type Box, GAP, type Geometry, tagBox } from "../ui/layout/frame.ts";
import { acrossBand, clearOfRows, rowShape } from "../ui/layout/polygons.ts";
import type { Panel } from "../ui/panels.ts";
import { pinnedFrom } from "../ui/panels.ts";
import { el, shown, withChildren } from "./dom.ts";

/**
 * Where the card may go: a bid keeps to the bid rooms, a hand's end clear of the hands (R-051), a lay-down offer is a
 * bar between the trick and your hand (John, 2026-12-11), the rest anywhere open.
 */
export type CardSpot = "bid" | "end" | "bar" | "open";

/**
 * Where a card goes: a bid beside the bid labels, a hand's end clear of the hands (R-051), a lay-down offer as a bar
 * between the trick and your hand (John), the rest in the middle.
 */
export function spotOf(kind: Panel["kind"] | "layDown"): CardSpot {
  if (kind === "bid") return "bid";
  if (kind === "layDown") return "bar";
  return kind === "teamEnd" || kind === "handEnd" ? "end" : "open";
}

/** The card is CARD_W wide at scale 1; the scale follows the screen's short side, within [MIN_K, MAX_K]. */
const CARD_W = 300;
/** A bar is at most BAR_W wide at scale 1, and as wide as its room under that: two short lines, not one long one. */
const BAR_W = 360;
/** The height just over your hand the bar takes: its two lines and their padding. */
const BAR_MIN_H = 64;
/** The height just over your hand the bar takes in one thin line. */
const BAR_LINE_H = 40;
/** A room this wide is wide enough: the bar goes no higher to find a wider one. */
const BAR_WIDE = 300;
/** The least width of a room for the bar in a line's height; else the whole height between the rows. */
const BAR_NARROWEST = 200;
/** How far up the bar's room moves at a time, looking for a wider place. */
const BAR_STEP = 4;
/** The bar in one thin line, where two don't fit: its words and "Why?", then its buttons, side by side. */
const BAR_LINE_W = 440;
const BASE_SIDE = 390;
const MIN_K = 0.9;
const MAX_K = 1.45;
/** How far the card may shrink to fit, and by how much at a time. */
const FLOOR_K = 0.6;
const K_STEP = 0.05;
/**
 * A hand's end keeps clear of the hands only at this scale or more: smaller is too small to read (Tennessee 51 upright,
 * between the slanted hands), so it goes in the open middle at full size instead, over the hands' inner ends.
 */
const END_MIN_K = 0.85;
/** A card narrowed to fit beside the bid labels keeps at least this share of its width: room for a usable slider. */
const NARROWEST = 0.55;
/**
 * Choosing a bid card's room: covering one seat's tag costs as much as shrinking the card by a quarter, so a full-size
 * card over the seat across beats a much smaller one over the empty history, but not one covering two seats (R-026).
 */
const TAG_COST = 4;

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function meets(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Nothing on the card is cut off at the sides: the card, and its scrolling body (which would clip a wide line). */
export function fitsAcross(boxes: readonly { readonly scrollWidth: number; readonly clientWidth: number }[]): boolean {
  return boxes.every((box) => box.scrollWidth <= box.clientWidth);
}

/** Whether a room that holds the card at scale `k` (null: never) is one it may take, for what the card is. */
export function roomTaken(spot: CardSpot, k: number | null): k is number {
  return k !== null && (spot !== "end" || k >= END_MIN_K);
}

/**
 * The room over the trick history for a lay-down's reason (why-box.ts): sideways the whole side panel, the history and
 * the scores, from under the BONES button down to the bottom margin, clear of the tiles in play (John,
 * 2026-12-13: "keep it outside of where all the dominoes are on the main area ... it can be filling more of the
 * vertical"); upright from the history's top down to a gap above the highest played-tile spot, across the history's
 * width. Null where there is no room.
 */
export function raisedRoom(geo: Geometry): Box | null {
  const history = geo.history.box;
  if (geo.sideways) {
    const parts = [history, geo.scores];
    const left = Math.min(...parts.map((box) => box.x));
    const right = Math.max(...parts.map((box) => box.x + box.w));
    const top = Math.min(geo.drawer.y, ...parts.map((box) => box.y));
    const bottom = Math.max(...parts.map((box) => box.y + box.h));
    return { x: left, y: top, w: right - left, h: bottom - top };
  }
  const below = Math.min(...geo.cutouts.map((box) => box.y)) - GAP;
  const h = below - history.y;
  return h > 0 ? { x: history.x, y: history.y, w: history.w, h } : null;
}

/**
 * The lay-down bar's room (John, 2026-12-11: "a small bar over your dominoes, between your dominoes and the current
 * trick, so it doesn't cover up anything"): across the open middle, from a gap under the lowest played-tile spot down
 * to a gap over your hand. It may cover your own tag (John, 2026-12-13: "it should cover up your placeholder"), never a
 * tile. Null where there is no room; where the bar doesn't fit, the offer is a card in the open middle as before.
 */
export function barRoom(geo: Geometry, tricks: number): Box | null {
  const top = Math.max(...geo.cutouts.map((box) => box.y + box.h)) + GAP;
  const bottom = geo.open.y + geo.open.h - GAP;
  if (bottom <= top) return null;
  const shapes = geo.rows.slice(1).map((row) => rowShape(row, tricks));
  // Between the other seats' rows where they reach down beside it (Tennessee 51's lower seats), at heights y0 to y1.
  const between = (y0: number, y1: number): Box | null => {
    const mid = geo.open.x + geo.open.w / 2;
    let left = geo.open.x;
    let right = geo.open.x + geo.open.w;
    for (const shape of shapes) {
      const span = acrossBand(shape, y0 - GAP, y1 + GAP);
      if (span === null) continue;
      if (span.right < mid) left = Math.max(left, span.right + GAP);
      else if (span.left > mid) right = Math.min(right, span.left - GAP);
    }
    return right > left ? { x: left, y: y0, w: right - left, h: y1 - y0 } : null;
  };
  // As low as it can be, just over your hand, and wide (John, 2026-12-13: "right on top of your dominoes ... a little
  // bit wider"): in two lines or else one, moving up only where the rows slanting in beside your hand leave it too
  // narrow, to the widest place under the trick; where neither line fits, the whole height between the rows.
  for (const h of [BAR_MIN_H, BAR_LINE_H]) {
    const best = lowestWide(between, top, bottom, h);
    if (best !== null && best.w >= BAR_NARROWEST) return best;
  }
  return between(top, bottom);
}

/** The lowest room `h` high from `top` to `bottom` that is BAR_WIDE wide, else the widest (the lowest of a tie). */
function lowestWide(
  between: (y0: number, y1: number) => Box | null,
  top: number,
  bottom: number,
  h: number,
): Box | null {
  let best: Box | null = null;
  for (let y = bottom - h; y >= top; y -= BAR_STEP) {
    const room = between(y, y + h);
    if (room === null) continue;
    if (room.w >= BAR_WIDE) return room;
    if (best === null || room.w > best.w + 1) best = room;
  }
  return best;
}

export class Card {
  readonly node = el("div", "panel off");
  #open: Box | null = null;
  /** Where the bid card may go, clear of the bid labels. */
  #bidRooms: readonly Box[] = [];
  /** Where a hand's end may go: the open middle clear of the other seats' hands. */
  #endRoom: Box | null = null;
  /** Where the lay-down bar goes: between the trick and your hand. */
  #barRoom: Box | null = null;
  #spot: CardSpot = "open";
  /** The seats' tags at their shortest: a bid card keeps off them where it can (R-026). */
  #tags: readonly Box[] = [];
  #k = 1;

  constructor(root: HTMLElement) {
    root.append(this.node);
  }

  /** `tricks`: a full hand's tiles, for the room clear of the hands. */
  place(geo: Geometry, tricks: number): void {
    this.#open = geo.open;
    this.#bidRooms = geo.bidRooms;
    this.#endRoom = clearOfRows(geo.open, geo.rows, tricks, GAP);
    this.#barRoom = barRoom(geo, tricks);
    this.#tags = geo.tags.map((spot) => tagBox(spot, spot.minW));
    this.#k = clamp(Math.min(geo.w, geo.h) / BASE_SIDE, MIN_K, MAX_K);
    this.#fit();
  }

  /** The card's parts: its rows of buttons at the foot stay pinned, the parts above them go in a body that scrolls. */
  fill(nodes: readonly HTMLElement[], spot: CardSpot): void {
    this.#spot = spot;
    const start = pinnedFrom(nodes.map((node) => node.classList.contains("row")));
    const body = withChildren(el("div", "body"), nodes.slice(0, start));
    this.node.replaceChildren(body, ...nodes.slice(start));
    this.#fit();
  }

  show(on: boolean): void {
    shown(this.node, on);
  }

  /** Nothing on the card may be pressed. */
  lock(locked: boolean): void {
    this.node.classList.toggle("locked", locked);
  }

  /**
   * Sizes the card to the screen and centres it in the open space, shrunk until it fits. A bid card goes beside the
   * bid labels or over the empty history, in the room where it hides least: each seat's tag it covers counts one, and
   * shrinking counts TAG_COST for the whole card (R-026). Only where no room holds it (the smallest phones on their
   * side) does it cover the labels. A card that still doesn't fit at its smallest is held to the room's height: its
   * body scrolls and its buttons stay in view (D5).
   */
  #fit(): void {
    const open = this.#open;
    if (open === null) return;
    const bar = this.#spot === "bar" && this.#barFits();
    this.node.classList.toggle("bar", bar);
    if (!bar) this.node.classList.remove("oneLine");
    const rooms = this.#roomsFor(this.#spot);
    const fitted = rooms.flatMap((room) => {
      const k = this.#shrink(room);
      if (!roomTaken(this.#spot, k)) return [];
      const covers = this.#tags.filter((tag) => meets(this.#at(room), tag)).length;
      return [{ room, k, cost: covers + TAG_COST * (1 - k / this.#k) }];
    });
    const best = fitted.reduce<(typeof fitted)[number] | undefined>(
      (a, b) => (a !== undefined && a.cost <= b.cost ? a : b),
      undefined,
    ) ?? { room: open, k: this.#shrink(open) ?? FLOOR_K };
    const { room } = best;
    this.#size(best.k, room);
    const card = this.node;
    const at = this.#at(room);
    card.style.maxHeight = `${Math.floor(room.h)}px`;
    card.style.left = `${Math.round(at.x)}px`;
    card.style.top = `${Math.round(at.y)}px`;
  }

  /**
   * Whether the lay-down bar fits its room: in two lines where they fit, else in one thin line (a phone on its side,
   * where the trick sits just over your hand); where neither fits, it is a card in the open middle as before.
   */
  #barFits(): boolean {
    const room = this.#barRoom;
    const classes = this.node.classList;
    classes.remove("oneLine");
    if (room === null) return false;
    classes.add("bar");
    if (roomTaken("bar", this.#shrink(room))) return true;
    classes.add("oneLine");
    if (roomTaken("bar", this.#shrink(room))) return true;
    classes.remove("oneLine");
    return false;
  }

  /** The rooms the card tries, best first; none means the open middle. */
  #roomsFor(spot: CardSpot): readonly Box[] {
    if (spot === "bid") return this.#bidRooms;
    if (spot === "bar") return this.#barRoom === null || !this.node.classList.contains("bar") ? [] : [this.#barRoom];
    return spot === "end" && this.#endRoom !== null ? [this.#endRoom] : [];
  }

  /**
   * The card's box as sized now: centred across the room, and down it where it is shorter; the lay-down bar sits at
   * the room's foot, just over your hand (John, 2026-12-13: "right on top of your dominoes").
   */
  #at(room: Box): Box {
    const w = this.node.offsetWidth;
    const h = Math.min(this.node.offsetHeight, room.h);
    const down = this.node.classList.contains("bar") ? room.h - h : (room.h - h) / 2;
    return { x: room.x + (room.w - w) / 2, y: room.y + down, w, h };
  }

  /** The biggest scale, down to FLOOR_K, at which the card fits the room both ways; null if it never does. */
  #shrink(room: Box): number | null {
    const card = this.node;
    for (let k = this.#k; ; k = Math.max(FLOOR_K, k - K_STEP)) {
      this.#size(k, room);
      const wideEnough = room.w >= NARROWEST * CARD_W * k;
      const across = fitsAcross([card, ...card.querySelectorAll<HTMLElement>(":scope > .body")]);
      if (wideEnough && card.offsetHeight <= room.h && across) return k;
      if (k <= FLOOR_K) return null;
    }
  }

  /** The card at scale k: CARD_W wide at scale 1, never wider than the room, as tall as its parts. */
  #size(k: number, room: Box): void {
    this.node.style.maxHeight = "";
    this.node.style.setProperty("--k", String(k));
    const classes = this.node.classList;
    const wide = classes.contains("oneLine") ? BAR_LINE_W : classes.contains("bar") ? BAR_W : CARD_W;
    this.node.style.width = `${Math.min(Math.round(wide * k), Math.floor(room.w))}px`;
  }
}
