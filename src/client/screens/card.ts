// The choice card's box (panel-view.ts says what is on it): sized to the screen, centred in the open middle of the
// table and shrunk until it fits there; a bid card keeps beside the bid labels. Its rows of buttons at the foot stay
// pinned in view while the parts above them scroll, when it is taller than its room (D5).

import type { Box, Geometry } from "../ui/layout/frame.ts";
import { pinnedFrom } from "../ui/panels.ts";
import { el, shown } from "./dom.ts";

/** The card is CARD_W wide at scale 1; the scale follows the screen's short side, within [MIN_K, MAX_K]. */
const CARD_W = 300;
const BASE_SIDE = 390;
const MIN_K = 0.9;
const MAX_K = 1.45;
/** How far the card may shrink to fit, and by how much at a time. */
const FLOOR_K = 0.6;
const K_STEP = 0.05;
/** A card narrowed to fit beside the bid labels keeps at least this share of its width: room for a usable slider. */
const NARROWEST = 0.55;

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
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
  /** The card shows a bid, so it keeps to the bid rooms. */
  #bidding = false;
  #k = 1;

  constructor(root: HTMLElement) {
    root.append(this.node);
  }

  place(geo: Geometry): void {
    this.#open = geo.open;
    this.#bidRooms = geo.bidRooms;
    this.#k = clamp(Math.min(geo.w, geo.h) / BASE_SIDE, MIN_K, MAX_K);
    this.#fit();
  }

  /** The card's parts: its rows of buttons at the foot stay pinned, the parts above them go in a body that scrolls. */
  fill(nodes: readonly HTMLElement[], bidding: boolean): void {
    this.#bidding = bidding;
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
   * bid labels: in the first room where it fits at full size, or else the one where it shrinks least; only where none
   * holds it (the smallest phones on their side) does it cover them. A card that still doesn't fit at its smallest is
   * held to the room's height: its body scrolls and its buttons stay in view (D5).
   */
  #fit(): void {
    const open = this.#open;
    if (open === null) return;
    const rooms = this.#bidding ? this.#bidRooms : [];
    const fitted = rooms.flatMap((room) => {
      const k = this.#shrink(room);
      return k === null ? [] : [{ room, k }];
    });
    const biggest = fitted.reduce<(typeof fitted)[number] | undefined>(
      (a, b) => (a !== undefined && a.k >= b.k ? a : b),
      undefined,
    );
    const best = fitted.find((f) => f.k >= this.#k) ?? biggest ?? { room: open, k: this.#shrink(open) ?? FLOOR_K };
    const { room } = best;
    this.#size(best.k, room);
    const card = this.node;
    card.style.maxHeight = `${Math.floor(room.h)}px`;
    card.style.left = `${Math.round(room.x + (room.w - card.offsetWidth) / 2)}px`;
    card.style.top = `${Math.round(room.y + Math.max(0, room.h - card.offsetHeight) / 2)}px`;
  }

  /** The biggest scale, down to FLOOR_K, at which the card fits the room both ways; null if it never does. */
  #shrink(room: Box): number | null {
    const card = this.node;
    for (let k = this.#k; ; k = Math.max(FLOOR_K, k - K_STEP)) {
      this.#size(k, room);
      const wideEnough = room.w >= NARROWEST * CARD_W * k;
      if (wideEnough && card.offsetHeight <= room.h && card.scrollWidth <= card.clientWidth) return k;
      if (k <= FLOOR_K) return null;
    }
  }

  /** The card at scale k: CARD_W wide at scale 1, never wider than the room, as tall as its parts. */
  #size(k: number, room: Box): void {
    this.node.style.maxHeight = "";
    this.node.style.setProperty("--k", String(k));
    this.node.style.width = `${Math.min(Math.round(CARD_W * k), Math.floor(room.w))}px`;
  }
}
