// What the screen lays out for each game (docs/PLAN-TN51-MOON.md): its table shape, how much of the height its history
// may take upright and how its history and scores are arranged, with the seats, tricks and BONES rows the frame is
// sized for. The one place the layout is chosen by the view's game.

import type { GameId } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import { bonesRows } from "./bones.ts";
import { fitCross } from "./layout/cross.ts";
import type { Board, Side } from "./layout/frame.ts";
import { fitHex } from "./layout/hex.ts";
import { fitMoon, moonSideOf, moonTop } from "./layout/moon.ts";
import { teamsSide, teamsSideOf } from "./layout/panel.ts";

/** What a game's screen looks like: everything on its board but what its rules give. */
type Look = Pick<Board, "fit" | "historyShare" | "arrange"> & {
  readonly side: ((seats: Pick<Board, "places" | "tricks">) => Side) | null;
};

/**
 * Each game's look: Texas 42's cross, its history as wide as the screen; Tennessee 51's hexagon, its six-by-six
 * history at most a fifth of the height; Texas Moon's cross with the widow, its tricks grouped by winner over three
 * score boxes.
 */
const LOOKS: { readonly [Id in GameId]: Look } = {
  t42: { fit: fitCross, historyShare: null, arrange: teamsSide, side: teamsSideOf },
  tn51: { fit: fitHex, historyShare: 0.2, arrange: teamsSide, side: teamsSideOf },
  moon: { fit: fitMoon, historyShare: null, arrange: moonTop, side: moonSideOf },
};

export function boardOf(game: GameId): Board {
  const rules = GAMES[game];
  const seats = { places: rules.seatRing.seats, tricks: rules.handSize };
  const { side, ...look } = LOOKS[game];
  return { ...seats, bonesRows: bonesRows(rules.tiles).length, ...look, side: side === null ? null : side(seats) };
}
