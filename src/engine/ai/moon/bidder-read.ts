// What a Texas Moon player against the bidder reads of the bidder's hand (John, 2026-12-14): of the hands the bidder
// could hold, given what the table has shown, the likely ones are those that make sense of the bid and the widow:
// a hand that can make the bid it made, and one that would rather lose the tile lying face up than any tile it kept
// ("figure out if the discard is worse than what he kept"). Each tile's chance of being in the bidder's hand is its
// share of the weighted deals.

import type { RngState } from "../../rng.ts";
import { seedRng } from "../../rng.ts";
import type { Tile } from "../../tiles.ts";
import type { MoonView } from "../../moon/view.ts";
import type { Deal } from "../deals.ts";
import { consistentDeals } from "../deals.ts";
import type { Knowledge } from "../knowledge.ts";
import { quietly } from "../why.ts";
import { chanceOf, prospects } from "./judge.ts";
import { MOON_BIDDING } from "./weights.ts";

/** Deals of the hidden tiles the reading weighs. */
export const READ_DEALS = 60;

/** A hand that would rather keep the face-up tile than one it kept still counts, at this weight. */
export const ODD_DISCARD = 0.25;

/** A seed from what the view shows, so the same view always reads the same. */
function seedOf(view: MoonView): RngState {
  const text = JSON.stringify([view.seat, view.handNo, view.hand, view.tricks, view.trick]);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return seedRng([hash >>> 0, 0x2545f491, view.handNo, view.tricks.length]);
}

/** How well `tiles` with `shown` face up makes the bid with the trump named: its chance of the tricks bid. */
function standing(view: MoonView, tiles: readonly Tile[], shown: Tile): number {
  const bid = view.high?.bid ?? null;
  if (view.contract === null || bid === null) return 1;
  const [prospect] = prospects(MOON_BIDDING, { tiles, shown }, [view.contract]);
  return prospect === undefined ? 1 : chanceOf(MOON_BIDDING, prospect, bid);
}

/**
 * How much sense the bidder's whole hand `tiles` makes: its chance of making the bid, times `ODD_DISCARD` when trading
 * the face-up tile back in for one it kept would have stood better (the tile lying there wasn't its worst).
 */
export function handSense(view: MoonView, tiles: readonly Tile[], shown: Tile): number {
  const kept = standing(view, tiles, shown);
  const better = tiles.some((t) => standing(view, [...tiles.filter((u) => u !== t), shown], t) > kept + 1e-9);
  return Math.max(kept, 0.01) * (better ? ODD_DISCARD : 1);
}

/** A deal of the hidden tiles, with how much sense it makes of the bidder's bid and widow. */
export interface WeightedDeal {
  readonly deal: Deal;
  readonly weight: number;
}

/** Deals of the hidden tiles consistent with the table, each weighed by `handSense`; empty when nothing can be read. */
export function weightedDeals(view: MoonView, k: Knowledge): WeightedDeal[] {
  const shown = view.widowShown ? view.widow : null;
  if (shown === null || k.me === k.bidder) return [];
  const deals = consistentDeals(k, view, READ_DEALS, seedOf(view)).deals;
  const played = [...view.tricks.flatMap((t) => t.plays), ...view.trick]
    .filter((p) => p.seat === k.bidder)
    .map((p) => p.tile);
  return quietly(() =>
    deals.map((deal) => ({ deal, weight: handSense(view, [...(deal[k.bidder] ?? []), ...played], shown) })),
  );
}

/** Each tile the bidder may hold in `deals` (`weightedDeals`), with its chance of being there; null with no deals. */
export function bidderOdds(deals: readonly WeightedDeal[], k: Knowledge): ReadonlyMap<Tile, number> | null {
  const odds = new Map<Tile, number>();
  let total = 0;
  for (const { deal, weight } of deals) {
    total += weight;
    for (const t of deal[k.bidder] ?? []) odds.set(t, (odds.get(t) ?? 0) + weight);
  }
  if (total === 0) return null;
  for (const [t, w] of odds) odds.set(t, w / total);
  return odds;
}
