// The strip at the top of the page (web/index.html #statusTint) that an iPhone home-screen app takes its status bar's
// colour from, and the page's theme-color for other phones. ui/status-bar.ts says which colour and when the strip is
// replaced; this does it.

import type { ScreenName } from "../ui/route.ts";
import { HOME_BLUE, replaceTimes, tintFor, underClock } from "../ui/status-bar.ts";

const STRIP = "statusTint";

export class StatusTint {
  readonly #page: Document;
  /** The colour on the strip: the page starts with home blue (style.css). */
  #shown = HOME_BLUE;
  #pending: ReturnType<typeof setTimeout>[] = [];

  constructor(page: Document) {
    this.#page = page;
  }

  /** Called on every route; changes the colour only when the screen calls for another one. */
  show(screen: ScreenName): void {
    // style.css hides the strip, and home.css its fade, while this is set.
    this.#page.documentElement.classList.toggle("underClock", underClock(screen));
    const times = replaceTimes(this.#shown, screen);
    if (times.length === 0) return;
    this.#shown = tintFor(screen);
    this.#page.querySelector('meta[name="theme-color"]')?.setAttribute("content", this.#shown);
    for (const timer of this.#pending) clearTimeout(timer);
    this.#pending = times.map((ms) => setTimeout(() => this.#replace(), ms));
  }

  /** Swaps the strip for a fresh one in the current colour, laid out at once so iOS sees a new element. */
  #replace(): void {
    const old = this.#page.getElementById(STRIP);
    if (old === null) return;
    const fresh = old.cloneNode(false) as HTMLElement;
    fresh.style.background = this.#shown;
    old.replaceWith(fresh);
    fresh.getBoundingClientRect();
  }
}
