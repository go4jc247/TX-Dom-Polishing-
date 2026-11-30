// What the screen lays out for each game (docs/PLAN-TN51-MOON.md): its table shape, with the seats, tricks and BONES
// rows the frame is sized for. The one place the layout is chosen by the view's game.

import type { GameId } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import { bonesRows } from "./bones.ts";
import { fitCross } from "./layout/cross.ts";
import { fitHex } from "./layout/hex.ts";
import type { Board, TableShape } from "./layout/frame.ts";

/** Each game's table shape: Texas 42's cross, Tennessee 51's hexagon. A game whose screen is not built yet has none. */
const SHAPES: { readonly [Id in GameId]: TableShape | null } = { t42: fitCross, tn51: fitHex };

/** The screen can lay this game out: it has a table shape. */
export function drawable(game: GameId): boolean {
  return SHAPES[game] !== null;
}

export function boardOf(game: GameId): Board {
  const fit = SHAPES[game];
  if (fit === null) throw new Error(`no table layout for ${game} yet`);
  const rules = GAMES[game];
  return { places: rules.seatRing.seats, tricks: rules.handSize, bonesRows: bonesRows(rules.tiles).length, fit };
}
