// Choosing the game on the home screen (John, 2026-12-04): New Game and Create Game spread the Texas Dominoes logo
// into the three games' logos side by side. The Texas Dominoes logo slides to the left and becomes Texas 42 on the way,
// Texas Moon slides out from behind it to the right, and Tennessee 51 comes up to the front in the middle. The logos
// are as big as the screen's width allows (John: bigger), each at its own shape, Tennessee 51 a little bigger in the
// middle, their edges just overlapping. This works out where each logo goes and where it starts; screens/game-pick.ts
// moves them.

import type { GameId } from "../../engine/games.ts";
import type { Box } from "./splash.ts";

/** The order the logos lie in, left to right. */
export const PICK_ORDER: readonly GameId[] = ["t42", "tn51", "moon"];

/** Each logo's shape, width over height (its image: 315x294, 471x315, 438x368). */
export const ASPECT: { readonly [Id in GameId]: number } = { t42: 315 / 294, tn51: 471 / 315, moon: 438 / 368 };

/** A place in the home screen's layer, in pixels. */
export interface Place extends Box {
  readonly height: number;
}

/** At least this much is kept clear at the screen's sides, in pixels. */
const MARGIN = 4;
/** Neighbouring logos overlap by this share of the narrower one's width. */
const OVERLAP = 0.12;
/** The middle logo is this much taller than the others. */
const MIDDLE = 1.12;
/** A side logo is at most this share of the Texas Dominoes logo's width tall (on wide screens). */
const MOST = 0.45;
/** Where the Texas Dominoes logo's drawing lies in its square image, as shares of its width (its image is 512 wide). */
const DRAWN = { left: 74 / 512, top: 94 / 512, width: 338 / 512 };

function heights(count: number): number[] {
  return Array.from({ length: count }, (_, i) => (count === 3 && i === 1 ? MIDDLE : 1));
}

/** How wide the row is, for side logos 1 px tall: the logos' widths less their overlaps. */
function rowPerPixel(games: readonly GameId[]): number {
  const tall = heights(games.length);
  const widths = games.map((game, i) => ASPECT[game] * (tall[i] ?? 1));
  let row = widths.reduce((sum, width) => sum + width, 0);
  for (let i = 1; i < widths.length; i += 1) row -= OVERLAP * Math.min(widths[i - 1] ?? 0, widths[i] ?? 0);
  return row;
}

/** The logos' places, for `games` left to right: as big as fit across the screen, centred on the logo's box. */
export function slotsFor(logo: Place, screenWidth: number, games: readonly GameId[] = PICK_ORDER): Place[] {
  if (games.length === 0) return [];
  const per = rowPerPixel(games);
  const side = Math.max(0, Math.min((screenWidth - 2 * MARGIN) / per, logo.width * MOST));
  const tall = heights(games.length);
  const middleX = logo.left + logo.width / 2;
  const middleY = logo.top + logo.height / 2;
  const places: Place[] = [];
  let left = middleX - (per * side) / 2;
  games.forEach((game, i) => {
    const height = side * (tall[i] ?? 1);
    const width = ASPECT[game] * height;
    const before = places[i - 1];
    if (before !== undefined) left -= OVERLAP * Math.min(before.width, width);
    places.push({ left, top: middleY - height / 2, width, height });
    left += width;
  });
  return places;
}

/** Where the Texas Dominoes logo's drawing lies in its box: Texas 42 starts there, as if it were the same logo. */
export function drawnPart(logo: Place): Place {
  const width = logo.width * DRAWN.width;
  return { left: logo.left + logo.width * DRAWN.left, top: logo.top + logo.width * DRAWN.top, width, height: width };
}

/** The box for the Texas Dominoes logo that puts its drawing over `slot`: where it slides to as it becomes Texas 42. */
export function homeOver(slot: Place): Place {
  const width = slot.width / DRAWN.width;
  return { left: slot.left - width * DRAWN.left, top: slot.top - width * DRAWN.top, width, height: width };
}

/** A box of `share` of the logo's width, centred in it: where the logos behind it start, small and hidden. */
export function behind(logo: Place, share: number): Place {
  const size = logo.width * share;
  return {
    left: logo.left + (logo.width - size) / 2,
    top: logo.top + (logo.height - size) / 2,
    width: size,
    height: size,
  };
}

/** Where each game's logo starts its move from: Texas 42 from the Texas Dominoes drawing, the others behind it. */
export function startFor(game: GameId, logo: Place): Place {
  if (game === "t42") return drawnPart(logo);
  return behind(logo, game === "tn51" ? 0.35 : 0.55);
}

/** Where the "Pick a game" label goes: just under the row, centred on the logo. */
export function labelAt(slots: readonly Place[], logo: Place): { readonly top: number; readonly middle: number } {
  const bottom = Math.max(logo.top + logo.height / 2, ...slots.map((slot) => slot.top + slot.height));
  return { top: bottom + 8, middle: logo.left + logo.width / 2 };
}
