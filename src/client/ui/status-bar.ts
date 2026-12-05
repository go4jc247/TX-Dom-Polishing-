// The status bar's colour on an iPhone home-screen app (I2): home blue at home and in the lobby, table green at the
// table. iOS 27 ignores theme-color there; it paints the bar the colour of a thin fixed strip at the top of the page,
// and reads that colour again only when the strip is a new element, so the page puts in a fresh strip a few times
// over the second after the colour changes (found on John's iPhone, his v14.4.5 and v14.4.7). The home screen has no
// strip: as in John's v14.4.8, its gradient and sunburst reach up under the clock.

import type { ScreenName } from "./route.ts";

/** The page's home colour (web/style.css `--home`, and the theme-color the page starts with). */
export const HOME_BLUE = "#0a3e8a";

/** The felt at the middle of its top edge (screens.css `.felt`), where the status bar meets it. */
export const TABLE_GREEN = "#0d6325";

/** When, in ms after the colour changes, the strip is replaced by a fresh one. */
export const REPLACE_AT: readonly number[] = [0, 120, 400, 1000];

/** The status bar's colour for a screen. */
export function tintFor(screen: ScreenName): string {
  return screen === "game" ? TABLE_GREEN : HOME_BLUE;
}

/** Whether a screen's own background shows under the clock, with no strip (and no fade from it) at the top. */
export function underClock(screen: ScreenName): boolean {
  return screen === "home";
}

/** When to replace the strip on showing `screen` while the strip shows `shown`: never if the colour stays. */
export function replaceTimes(shown: string, screen: ScreenName): readonly number[] {
  return tintFor(screen) === shown ? [] : REPLACE_AT;
}
