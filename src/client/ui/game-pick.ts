// Choosing the game on the home screen (John, 2026-12-04): New Game spreads the Texas Dominoes logo into the three
// games' logos side by side. The Texas Dominoes logo slides to the left and becomes Texas 42 on the way, Texas Moon
// slides out from behind it to the right, and Tennessee 51 comes up to the front in the middle. This works out where
// each logo goes and where it starts; screens/game-pick.ts moves them.

import type { GameId } from "../../engine/games.ts";
import type { Box } from "./splash.ts";

/** The order the logos lie in, left to right. */
export const PICK_ORDER: readonly GameId[] = ["t42", "tn51", "moon"];

/** A logo's place: a square box in the home screen's layer, in pixels. */
export interface Square extends Box {
  readonly height: number;
}

/** Space between the logos, and at least this much kept clear at the screen's sides, in pixels. */
const GAP = 10;
const MARGIN = 14;
/** A logo is at most this share of the Texas Dominoes logo's width. */
const MOST = 0.5;

/** The logos' places: side by side, as wide as fit, centred on the Texas Dominoes logo's box. */
export function slotsFor(logo: Square, screenWidth: number, count: number): Square[] {
  if (count <= 0) return [];
  const fit = (screenWidth - 2 * MARGIN - GAP * (count - 1)) / count;
  const size = Math.max(0, Math.min(logo.width * MOST, fit));
  const row = size * count + GAP * (count - 1);
  const left = logo.left + logo.width / 2 - row / 2;
  const top = logo.top + logo.height / 2 - size / 2;
  return Array.from({ length: count }, (_, i) => ({ left: left + i * (size + GAP), top, width: size, height: size }));
}

/** A square of `share` of the logo's width, centred in it: where the logos behind it start, small and hidden. */
export function behind(logo: Square, share: number): Square {
  const size = logo.width * share;
  return {
    left: logo.left + (logo.width - size) / 2,
    top: logo.top + (logo.height - size) / 2,
    width: size,
    height: size,
  };
}

/** Where each game's logo starts its move from: Texas 42 from the Texas Dominoes logo itself, the others behind it. */
export function startFor(game: GameId, logo: Square): Square {
  if (game === "t42") return logo;
  return behind(logo, game === "tn51" ? 0.35 : 0.55);
}
