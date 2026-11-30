// What the screen lays out for each game (docs/PLAN-TN51-MOON.md): its table shape and how much of the height its
// history may take upright, with the seats, tricks and BONES rows the frame is sized for. The one place the layout is
// chosen by the view's game.

import type { GameId } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import { bonesRows } from "./bones.ts";
import { fitCross } from "./layout/cross.ts";
import { fitHex } from "./layout/hex.ts";
import type { Board } from "./layout/frame.ts";

/** What a game's screen looks like: everything on its board but what its rules give. */
type Look = Pick<Board, "fit" | "historyShare">;

/**
 * Each game's look: Texas 42's cross, its history as wide as the screen; Tennessee 51's hexagon, its six-by-six
 * history at most a fifth of the height. A game whose screen is not built yet has none.
 */
const LOOKS: { readonly [Id in GameId]: Look | null } = {
  t42: { fit: fitCross, historyShare: null },
  tn51: { fit: fitHex, historyShare: 0.2 },
  // Texas Moon's cross with the widow comes with its screen (docs/PLAN-TN51-MOON.md stage 7); until then it is not offered.
  moon: null,
};

/** The screen can lay this game out: it has a table shape. */
export function drawable(game: GameId): boolean {
  return LOOKS[game] !== null;
}

export function boardOf(game: GameId): Board {
  const look = LOOKS[game];
  if (look === null) throw new Error(`no table layout for ${game} yet`);
  const rules = GAMES[game];
  return { places: rules.seatRing.seats, tricks: rules.handSize, bonesRows: bonesRows(rules.tiles).length, ...look };
}
