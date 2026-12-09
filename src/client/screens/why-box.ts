// A lay-down's reason in a small box of its own (John, 2026-12-08): tapping "Why?" hides the card and opens this box
// over the trick history, so the tiles in play stay in sight. It says the reason ("You lost the hand because:" and the
// reason, at a hand's end), and carries the card's own buttons (Next Hand, or Lay Down and No Thanks), with Back to
// return to the card. The buttons are the card's: moved here while the box is open, and back again on Back.

import type { Box } from "../ui/layout/frame.ts";
import type { Geometry } from "../ui/layout/frame.ts";
import { raisedRoom } from "./card.ts";
import { button, el, shown } from "./dom.ts";

/** The box at its widest: a tablet's history runs across the whole screen, too wide a line to read. */
export const WHY_MAX_W = 440;

/** Where the box may go: the trick history's room, no wider than WHY_MAX_W and centred in it. */
export function whyRoom(geo: Geometry): Box | null {
  const room = raisedRoom(geo);
  if (room === null) return null;
  const w = Math.min(room.w, WHY_MAX_W);
  return { x: room.x + (room.w - w) / 2, y: room.y, w, h: room.h };
}

export class WhyBox {
  readonly #node = el("div", "panel whyBox off");
  /** Where the card's buttons came from, to put them back. */
  #home: { readonly parent: HTMLElement; readonly rows: readonly HTMLElement[] } | null = null;

  constructor(root: HTMLElement) {
    root.append(this.#node);
  }

  /** Over the trick history: upright down to above the played tiles, sideways the side panel's history. */
  place(geo: Geometry): void {
    const room = whyRoom(geo);
    if (room === null) return;
    const style = this.#node.style;
    style.left = `${Math.round(room.x)}px`;
    style.top = `${Math.round(room.y)}px`;
    style.width = `${Math.floor(room.w)}px`;
    style.maxHeight = `${Math.floor(room.h)}px`;
  }

  get open(): boolean {
    return this.#home !== null;
  }

  /**
   * Opens with `intro` (may be empty) over `why`, the card's button rows (taken from `card`) under it, and Back, which
   * closes the box and calls `back` to show the card again.
   */
  show(intro: string, why: string, card: HTMLElement, back: () => void): void {
    const rows = [...card.querySelectorAll<HTMLElement>(":scope > .row")];
    this.#home = { parent: card, rows };
    const backBtn = button("Back", "plain small", () => {
      this.close();
      back();
    });
    const text = el("div", "whyText");
    if (intro !== "") text.append(el("div", "whyIntro", intro));
    text.append(el("div", "", why));
    this.#node.replaceChildren(text, ...rows, backBtn);
    shown(this.#node, true);
  }

  /** Closes the box, its buttons back on the card they came from. */
  close(): void {
    const home = this.#home;
    this.#home = null;
    shown(this.#node, false);
    if (home !== null) home.parent.append(...home.rows);
  }

  /** Closes the box for good: the card is drawn anew, so its old buttons are not put back. */
  drop(): void {
    this.#home = null;
    shown(this.#node, false);
    this.#node.replaceChildren();
  }
}
