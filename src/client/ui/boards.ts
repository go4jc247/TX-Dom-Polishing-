// What the screen lays out for each game (docs/PLAN-TN51-MOON.md): its table shape, how much of the height its history
// may take upright and how its history and scores are arranged, with the seats, tricks and BONES rows the frame is
// sized for. The one place the layout is chosen by the view's game.

import type { GameId } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import { bonesRows } from "./bones.ts";
import { fitCross } from "./layout/cross.ts";
import type { Board } from "./layout/frame.ts";
import { teamsTop } from "./layout/frame.ts";
import { fitHex } from "./layout/hex.ts";
import { fitMoon, moonTop } from "./layout/moon.ts";

/** What a game's screen looks like: everything on its board but what its rules give. */
type Look = Pick<Board, "fit" | "historyShare" | "arrange">;

/**
 * Each game's look: Texas 42's cross, its history as wide as the screen; Tennessee 51's hexagon, its six-by-six
 * history at most a fifth of the height; Texas Moon's cross with the widow, its tricks grouped by winner over three
 * score boxes.
 */
const LOOKS: { readonly [Id in GameId]: Look } = {
  t42: { fit: fitCross, historyShare: null, arrange: teamsTop },
  tn51: { fit: fitHex, historyShare: 0.2, arrange: teamsTop },
  moon: { fit: fitMoon, historyShare: null, arrange: moonTop },
};

export function boardOf(game: GameId): Board {
  const rules = GAMES[game];
  return {
    places: rules.seatRing.seats,
    tricks: rules.handSize,
    bonesRows: bonesRows(rules.tiles).length,
    ...LOOKS[game],
  };
}
