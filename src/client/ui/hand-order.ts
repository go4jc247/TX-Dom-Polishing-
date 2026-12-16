// The order your tiles lie in (R-054). Until trump is named they lie highest first. Once it is named they sort
// themselves the way a player holds them: trumps first, highest to lowest, then each other suit together, its double
// leading. A tile dragged sideways goes where it was dropped and the others slide over; the order the player chose
// holds until the game screen lets it go (a new hand, or trump named after a drag in the bidding).
//
// The order covers the tiles you were dealt this hand, the played ones too: a played tile's place stays empty, so a
// tile never moves when another is played.
//
// Each tile lies with the suit it sorts under on top (a tile is drawn high end up, so a trump whose trump pip is its
// low end lies turned), and the sort runs slowly enough to follow. A long press on a tile lifts it and turns it end
// for end (R-055).

import type { Contract, Suit } from "../../engine/core/contract.ts";
import { ledSuit, rankIn } from "../../engine/core/contract.ts";
import type { Tile } from "../../engine/tiles.ts";
import { byHighFirst, isDouble, low } from "../../engine/tiles.ts";
import type { Row } from "./layout/frame.ts";
import { tileInRow } from "./layout/frame.ts";
import type { Tried } from "./try-trump.ts";
import { triedOrder } from "./try-trump.ts";

/** A press on your tile that moves this far, more across than up or down, is a drag (a tap moves less). */
export const DRAG_PX = 10;

/** How high a dragged tile is lifted above its row, so it shows it is picked up. */
export const LIFT_PX = 8;

/** How long a press on your tile, held still, takes to lift it for turning (R-055). */
export const LONG_PRESS_MS = 450;

/** How much bigger a tile lifted for turning is drawn, so it shows it is off the table. */
export const LIFT_SCALE = 1.12;

/** How long a tile a long press lifts takes to rise and turn end for end. */
export const TURN_MS = 320;

/** The pace the hand sorts at when trump is named, against the game's speed, and the pause before it starts. */
export const SORT_PACE = 0.5;
export const SORT_PAUSE_MS = 250;

/** Where a suit sorts: trump first, then doubles when they are a suit of their own (Nello), then pips high to low. */
function suitPlace(suit: Suit): number {
  if (suit === "trump") return 0;
  if (suit === "doubles") return 1;
  return 10 - suit;
}

/** The order tiles sort in when nothing was chosen: by suit under a contract, else highest first. */
export function sortedHand(tiles: readonly Tile[], contract: Contract | null): Tile[] {
  if (contract === null) return [...tiles].sort(byHighFirst);
  const key = (t: Tile): { place: number; rank: number } => {
    const suit = ledSuit(t, contract);
    return { place: suitPlace(suit), rank: rankIn(t, suit, contract) };
  };
  return [...tiles].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return ka.place - kb.place || kb.rank - ka.rank || byHighFirst(a, b);
  });
}

/**
 * The order `dealt` lies in: the order chosen, for the tiles it holds, with any tile it lacks (Texas Moon's widow
 * traded in) at its place in the sorted order. Before trump is named, a trump being tried (try-trump.ts) sorts them.
 */
export function handOrder(
  dealt: readonly Tile[],
  contract: Contract | null,
  chosen: readonly Tile[] | null,
  tried: Tried | null = null,
): Tile[] {
  const sorted = contract === null && tried !== null ? triedOrder(dealt, tried) : sortedHand(dealt, contract);
  if (chosen === null) return sorted;
  const order = chosen.filter((t) => dealt.includes(t));
  sorted.forEach((t, i) => {
    if (!order.includes(t)) order.splice(Math.min(i, order.length), 0, t);
  });
  return order;
}

/**
 * Whether `tile` lies turned, its low end on top: when it sorts under its low end (a trump whose trump pip is its low
 * end), or you turned it; turning such a tile again puts its high end back on top.
 */
export function liesTurned(tile: Tile, contract: Contract | null, turned: readonly Tile[]): boolean {
  const lowSuit = contract?.kind === "pip" && !isDouble(tile) && low(tile) === contract.pip;
  return lowSuit !== turned.includes(tile);
}

/** The tiles turned, with `tile` turned once more (or back). */
export function turnedOnce(turned: readonly Tile[], tile: Tile): Tile[] {
  return turned.includes(tile) ? turned.filter((t) => t !== tile) : [...turned, tile];
}

/** The order with `tile` taken out and put back at index `to`. */
export function moved(order: readonly Tile[], tile: Tile, to: number): Tile[] {
  const rest = order.filter((t) => t !== tile);
  rest.splice(Math.max(0, Math.min(to, rest.length)), 0, tile);
  return rest;
}

/** The place in a row of `n` whose centre is nearest `x`. */
export function nearestPlace(row: Row, n: number, x: number): number {
  let best = 0;
  for (let i = 1; i < n; i += 1) {
    if (Math.abs(tileInRow(row, i, n).x - x) < Math.abs(tileInRow(row, best, n).x - x)) best = i;
  }
  return best;
}

/** What a press on your tile has become so far: still a tap, a sideways drag, or something else (a swipe up). */
export function claimTilePress(dx: number, dy: number): "tap" | "drag" | "other" {
  if (Math.abs(dx) < DRAG_PX && Math.abs(dy) < DRAG_PX) return "tap";
  return Math.abs(dx) > Math.abs(dy) ? "drag" : "other";
}
