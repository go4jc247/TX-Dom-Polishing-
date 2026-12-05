// Deals shared by the bots' tests.

import type { PerSeat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";

export const SIXES = { kind: "pip", pip: 6 } as const;

// Seat 0 holds six trumps and the 4-2; only seat 1's 4-4 beats the 4-2 for the other side.
export const SIX_TRUMPS: PerSeat<readonly Tile[]> = [
  ["66", "65", "64", "63", "62", "61", "42"],
  ["44", "31", "30", "21", "20", "10", "00"],
  ["60", "55", "54", "43", "52", "51", "50"],
  ["53", "41", "40", "33", "32", "22", "11"],
];
