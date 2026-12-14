// The set alert's words over the table (ui/set-alert.ts says when): a small label just above the tile that set the
// bidder, green when another player is set and red when it is you. It rises into place and leaves the same way, on the
// shared curves; with reduced motion it simply shows. The tile's own grow and jiggle is the tile layer's (pop).

import type { Point } from "../ui/layout/frame.ts";
import { el } from "./dom.ts";

export class SetAlertView {
  readonly #label = el("div", "setAlert off");
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** Counts the alerts asked for, so one still waiting for its tile is dropped once another frame comes. */
  #asked = 0;

  constructor(root: HTMLElement) {
    this.#label.setAttribute("role", "status");
    root.append(this.#label);
  }

  /** Shows `words` centred at `at` (just above the tile) for `ms`, as good news or bad. */
  show(at: Point, words: string, good: boolean, ms: number): void {
    clearTimeout(this.#timer);
    this.#label.textContent = words;
    this.#label.style.left = `${at.x}px`;
    this.#label.style.top = `${at.y}px`;
    this.#label.classList.toggle("good", good);
    this.#label.classList.toggle("bad", !good);
    this.#label.classList.remove("off");
    this.#timer = setTimeout(() => this.hide(), ms);
  }

  /** The tile that set the bidder grows and jiggles for `ms` (its faces do: set-alert.css). */
  pop(tile: HTMLElement, ms: number): void {
    tile.style.setProperty("--popMs", `${Math.round(ms)}ms`);
    tile.classList.remove("setPop");
    void tile.offsetWidth;
    tile.classList.add("setPop");
    tile.addEventListener("animationend", () => tile.classList.remove("setPop"), { once: true });
  }

  /** Runs `show` once `tile` has stopped moving, unless another frame comes first (`cancel`). */
  whenStill(tile: HTMLElement, show: () => void): void {
    const asked = ++this.#asked;
    const moving = tile.getAnimations().map((a) => a.finished.catch(() => undefined));
    void Promise.all(moving).then(() => {
      if (asked === this.#asked) show();
    });
  }

  /** A new frame: an alert still waiting won't show, and one showing goes. */
  cancel(): void {
    this.#asked += 1;
    this.hide();
  }

  hide(): void {
    clearTimeout(this.#timer);
    this.#label.classList.add("off");
  }
}
