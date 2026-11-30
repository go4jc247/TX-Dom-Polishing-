// The Texas 42 table the client tests draw on: a phone upright (390x844 with a notch) and on its side, and the number
// of tile elements its set needs.

import { GAMES } from "../../../src/engine/games.ts";
import { boardOf } from "../../../src/client/ui/boards.ts";
import type { Geometry } from "../../../src/client/ui/layout/frame.ts";
import { layout } from "../../../src/client/ui/layout/frame.ts";

export const T42_BOARD = boardOf("t42");

/** The elements: one per tile of Texas 42's set. */
export const TILES = GAMES.t42.tiles.length;

export const PHONE: Geometry = layout(390, 844, { top: 47, right: 0, bottom: 34, left: 0 }, T42_BOARD);
export const PHONE_SIDEWAYS: Geometry = layout(844, 390, { top: 0, right: 47, bottom: 21, left: 47 }, T42_BOARD);
