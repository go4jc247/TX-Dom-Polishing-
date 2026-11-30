// The tables the client tests draw on: Texas 42 on a phone upright (390x844 with a notch) and on its side, and the
// number of tile elements its set needs; Tennessee 51's hexagon on the same phone; the screens every layout is tested
// on; and a stand-in ring shape, to see the frame carry any number of places.

import { GAMES } from "../../../src/engine/games.ts";
import { boardOf } from "../../../src/client/ui/boards.ts";
import type { Box, Geometry, Insets, TablePart, TableRoom } from "../../../src/client/ui/layout/frame.ts";
import { atPlace, labelBox, layout } from "../../../src/client/ui/layout/frame.ts";

export const T42_BOARD = boardOf("t42");
export const TN51_BOARD = boardOf("tn51");

/** The elements: one per tile of Texas 42's set. */
export const TILES = GAMES.t42.tiles.length;

/** The phone's safe areas upright (a notch at the top, a home bar below) and on its side. */
export const NOTCH: Insets = { top: 47, right: 0, bottom: 34, left: 0 };
export const NOTCH_SIDEWAYS: Insets = { top: 0, right: 47, bottom: 21, left: 47 };
/** A phone on its side with its notch on one side only, as iOS gives the insets. */
export const NOTCH_LEFT: Insets = { top: 0, right: 0, bottom: 21, left: 47 };
export const NOTCH_RIGHT: Insets = { top: 0, right: 47, bottom: 21, left: 0 };
export const BAR: Insets = { top: 20, right: 0, bottom: 0, left: 0 };
export const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Phones, tablets and desktops, upright and sideways, that every table layout is tested on. */
export const SCREENS: readonly (readonly [number, number, Insets])[] = [
  [320, 568, BAR],
  [375, 667, BAR],
  [390, 844, NOTCH],
  [430, 932, NOTCH],
  [820, 1180, BAR],
  [568, 320, NONE],
  [667, 375, NONE],
  [844, 390, NOTCH_SIDEWAYS],
  [932, 430, NOTCH_LEFT],
  [932, 430, NOTCH_RIGHT],
  [1180, 820, BAR],
  [1280, 800, NONE],
  [1440, 900, NONE],
  [1920, 1080, NONE],
];

export function safeArea(w: number, h: number, insets: Insets): Box {
  return { x: insets.left, y: insets.top, w: w - insets.left - insets.right, h: h - insets.top - insets.bottom };
}

export const PHONE: Geometry = layout(390, 844, NOTCH, T42_BOARD);
export const PHONE_SIDEWAYS: Geometry = layout(844, 390, NOTCH_SIDEWAYS, T42_BOARD);
export const SIX_SEAT_PHONE: Geometry = layout(390, 844, NOTCH, TN51_BOARD);

/** A stand-in shape with `places` seats round a circle in the table, to see the frame carry any number of places. */
export function ring(places: number): (room: TableRoom) => TablePart {
  return (room) => {
    const cx = room.area.x + room.area.w / 2;
    const cy = (room.top + room.handTop) / 2;
    const spots = Array.from({ length: places }, (_, p) => ({
      x: cx + 60 * Math.sin((2 * Math.PI * p) / places),
      y: cy + 60 * Math.cos((2 * Math.PI * p) / places),
    }));
    return {
      labels: spots.map((spot) => labelBox(spot)),
      rows: spots.map((spot, p) => (p === 0 ? room.hand : { ...spot, dx: 0, dy: 0, rot: 0, scale: 0.3 })),
      spots,
      played: 0.3,
      tags: spots.map((spot) => ({ ...spot, minW: 40, maxW: 60, align: "middle" as const })),
      lead: { x: cx - 20, y: cy - 28, w: 40, h: 56 },
      trump: atPlace(room.corners, 0)(40),
      trumpScale: 1,
      widow: null,
    };
  };
}
