// Choosing the game on the home screen (John, 2026-12-04): New Game and Create Game spread the Texas Dominoes logo
// into the three games' logos side by side. The Texas Dominoes logo slides to the left and becomes Texas 42 on the way,
// Texas Moon slides out from behind it to the right, and Tennessee 51 comes up to the front in the middle. The logos
// are as big as the screen's width allows (John: bigger), each at its own shape, with clear space between them and at
// the screen's sides (John: no overlapping). The chosen one is full size and the others 10% smaller; choosing another
// grows it and the rest make room. This works out where each logo goes and where it starts; screens/game-pick.ts moves
// them.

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

/** Shorter than this, a screen on its side is a phone's (home.css's matching media query). */
export const SHORT = 600;

/** Kept clear at the screen's sides, and between neighbouring logos, in pixels. */
const MARGIN = 10;
const GAP = 8;
/** The logos not chosen are this share of the chosen one's size. */
const OTHER = 0.9;
/** The chosen logo is at most this share of the Texas Dominoes logo's width tall (on wide screens). */
const MOST = 0.45;
/** Where the Texas Dominoes logo's drawing lies in its square image, as shares of its width (its image is 512 wide). */
const DRAWN = { left: 74 / 512, top: 94 / 512, width: 338 / 512 };

/** Each logo's height as a share of the chosen one's: 1 for the chosen (or every logo, with none chosen). */
function heights(games: readonly GameId[], chosen: GameId | null): number[] {
  return games.map((game) => (chosen === null || game === chosen ? 1 : OTHER));
}

/** How wide the logos are together, for a chosen logo 1 px tall (the gaps aside). */
function rowPerPixel(games: readonly GameId[], chosen: GameId | null): number {
  const tall = heights(games, chosen);
  return games.reduce((sum, game, i) => sum + ASPECT[game] * (tall[i] ?? 1), 0);
}

/**
 * The logos' places, for `games` left to right with `chosen` full size and the others 10% smaller: as big as fit
 * across the screen, apart, centred on the logo's box.
 */
export function slotsFor(
  logo: Place,
  screenWidth: number,
  chosen: GameId | null = null,
  games: readonly GameId[] = PICK_ORDER,
): Place[] {
  if (games.length === 0) return [];
  const per = rowPerPixel(games, chosen);
  const gaps = GAP * (games.length - 1);
  const full = Math.max(0, Math.min((screenWidth - 2 * MARGIN - gaps) / per, logo.width * MOST));
  const tall = heights(games, chosen);
  const middleX = logo.left + logo.width / 2;
  const middleY = logo.top + logo.height / 2;
  const places: Place[] = [];
  let left = middleX - (per * full + gaps) / 2;
  games.forEach((game, i) => {
    const height = full * (tall[i] ?? 1);
    const width = ASPECT[game] * height;
    places.push({ left, top: middleY - height / 2, width, height });
    left += width + GAP;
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

/**
 * A phone on its side: the home screen's logo on the left, its buttons on the right (home.css), and the game choice's
 * logos stacked down the left, one over another (John, 2026-12-13). Wider than tall and short, as phones are.
 */
export function stacked(width: number, height: number): boolean {
  return width > height && height < SHORT;
}

/** The room "Pick a game" takes under the stacked logos. */
const LABEL_ROOM = 30;

/**
 * The logos stacked one over another, Texas 42 at the top: as big as fit down a screen `screenHeight` tall less its
 * margins and the label under them, no wider than the logo's box, centred on the logo's middle line across.
 */
export function columnFor(
  logo: Place,
  screenHeight: number,
  chosen: GameId | null = null,
  games: readonly GameId[] = PICK_ORDER,
): Place[] {
  if (games.length === 0) return [];
  const tall = heights(games, chosen);
  const per = tall.reduce((sum, t) => sum + t, 0);
  const gaps = GAP * (games.length - 1);
  const widest = Math.max(...games.map((game, i) => ASPECT[game] * (tall[i] ?? 1)));
  const full = Math.max(0, Math.min((screenHeight - 2 * MARGIN - gaps - LABEL_ROOM) / per, logo.width / widest));
  const middleX = logo.left + logo.width / 2;
  let top = (screenHeight - (per * full + gaps + LABEL_ROOM)) / 2;
  return games.map((game, i) => {
    const height = full * (tall[i] ?? 1);
    const width = ASPECT[game] * height;
    const place = { left: middleX - width / 2, top, width, height };
    top += height + GAP;
    return place;
  });
}

/** Where the "Pick a game" label goes: just under the row, centred on the logo. */
export function labelAt(slots: readonly Place[], logo: Place): { readonly top: number; readonly middle: number } {
  const bottom = Math.max(logo.top + logo.height / 2, ...slots.map((slot) => slot.top + slot.height));
  return { top: bottom + 8, middle: logo.left + logo.width / 2 };
}
