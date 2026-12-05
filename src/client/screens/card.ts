// The choice card's box (panel-view.ts says what is on it): sized to the screen, centred in the open middle of the
// table and shrunk until it fits there; a bid card keeps beside the bid labels. Its rows of buttons at the foot stay
// pinned in view while the parts above them scroll, when it is taller than its room (D5).

import { type Box, GAP, type Geometry, tagBox } from "../ui/layout/frame.ts";
import { clearOfRows } from "../ui/layout/polygons.ts";
import { pinnedFrom } from "../ui/panels.ts";
import { el, shown } from "./dom.ts";

/** Where the card may go: a bid keeps to the bid rooms, a hand's end clear of the hands (R-051), the rest anywhere open. */
export type CardSpot = "bid" | "end" | "open";

/** The card is CARD_W wide at scale 1; the scale follows the screen's short side, within [MIN_K, MAX_K]. */
const CARD_W = 300;
const BASE_SIDE = 390;
const MIN_K = 0.9;
const MAX_K = 1.45;
/** How far the card may shrink to fit, and by how much at a time. */
const FLOOR_K = 0.6;
const K_STEP = 0.05;
/**
 * A hand's end shrinks only this far to stay clear of the hands; where even that doesn't fit (Tennessee 51's six seats
 * leave a strip about 140 px wide), it goes in the open middle over the side hands, readable, instead.
 */
const END_FLOOR_K = 0.8;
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

function withChildren(node: HTMLElement, children: readonly HTMLElement[]): HTMLElement {
  node.append(...children);
  return node;
}

export class Card {
  readonly node = el("div", "panel off");
  #open: Box | null = null;
  /** Where the bid card may go, clear of the bid labels. */
  #bidRooms: readonly Box[] = [];
  /** Where a hand's end may go: the open middle clear of the other seats' hands. */
  #endRoom: Box | null = null;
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
    const rooms = this.#roomsFor(this.#spot);
    const floor = this.#spot === "end" ? END_FLOOR_K : FLOOR_K;
    const fitted = rooms.flatMap((room) => {
      const k = this.#shrink(room, floor);
      if (k === null) return [];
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

  /** The rooms the card tries, best first; none means the open middle. */
  #roomsFor(spot: CardSpot): readonly Box[] {
    if (spot === "bid") return this.#bidRooms;
    return spot === "end" && this.#endRoom !== null ? [this.#endRoom] : [];
  }

  /** The card's box as sized now: centred across the room, and down it where it is shorter. */
  #at(room: Box): Box {
    const w = this.node.offsetWidth;
    const h = Math.min(this.node.offsetHeight, room.h);
    return { x: room.x + (room.w - w) / 2, y: room.y + (room.h - h) / 2, w, h };
  }

  /**
   * The biggest scale, down to `floor`, at which the card fits the room both ways, nothing inside it cut off at the
   * sides (its body clips what runs past its edge); null if it never does.
   */
  #shrink(room: Box, floor = FLOOR_K): number | null {
    const card = this.node;
    const body = card.querySelector<HTMLElement>(":scope > .body");
    for (let k = this.#k; ; k = Math.max(floor, k - K_STEP)) {
      this.#size(k, room);
      const wideEnough = room.w >= NARROWEST * CARD_W * k;
      const unclipped = card.scrollWidth <= card.clientWidth && (body === null || body.scrollWidth <= body.clientWidth);
      if (wideEnough && card.offsetHeight <= room.h && unclipped) return k;
      if (k <= floor) return null;
    }
  }

  /** The card at scale k: CARD_W wide at scale 1, never wider than the room, as tall as its parts. */
  #size(k: number, room: Box): void {
    this.node.style.maxHeight = "";
    this.node.style.setProperty("--k", String(k));
    this.node.style.width = `${Math.min(Math.round(CARD_W * k), Math.floor(room.w))}px`;
  }
}
