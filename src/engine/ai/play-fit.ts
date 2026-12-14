// How well a deal fits the tiles the other seats have played (R-062), for the searching bot's deals (search-play.ts).
// Each earlier play by another seat is judged by the old play (play.ts) from that seat's hand at the time in the deal:
// a tile the old play would have chosen is likely, any other tile less so. So a seat that threw count onto its
// partner's trick, or kept a suit back, makes the deals where that was the sensible play likelier. A weight, never a
// yes or no, since players don't follow any one rule.

import type { Play } from "../core/contract.ts";
import { legalPlays } from "../core/contract.ts";
import type { Tile } from "../tiles.ts";
import type { Trick } from "../core/trick.ts";
import { rulesetOf } from "../t42/rulesets.ts";
import type { SeatView } from "../t42/view.ts";
import type { Deal } from "./deals.ts";
import { knowFrom } from "./knowledge.ts";
import type { PlayStrategy } from "./play.ts";
import { trumpPlay } from "./play.ts";
import { quietly } from "./why.ts";

/**
 * How likely a tile the old play would not have chosen is, against one it would. Measured in tx-dom-ref/scratch/r062
 * over 4,000 hands: 0.15 made the most contracts (0.35 and 0.05 fewer).
 */
export const OFF_POLICY = 0.15;

/** Every play of the hand so far, in order, with the tricks finished before it and the trick it was played to. */
interface Moment {
  readonly play: Play;
  readonly before: readonly Trick[];
  readonly onTrick: readonly Play[];
}

function momentsOf(view: SeatView): Moment[] {
  const out: Moment[] = [];
  const all = [...view.tricks.map((t) => t.plays), view.trick];
  all.forEach((plays, i) => {
    plays.forEach((play, j) => out.push({ play, before: view.tricks.slice(0, i), onTrick: plays.slice(0, j) }));
  });
  return out;
}

/** The weight of `deal` from the plays the other seats made, each judged by `strategy` (the old play by default). */
export function playFitOf(view: SeatView, deal: Deal, strategy: PlayStrategy = trumpPlay): number {
  const rules = rulesetOf(view.game);
  const contract = view.contract;
  const high = view.high;
  if (contract === null || high === null) return 1;
  const moments = momentsOf(view);
  // Each seat's hand at a moment: its tiles in the deal plus every tile it played from that moment on.
  let weight = 1;
  moments.forEach((m, n) => {
    const seat = m.play.seat;
    if (seat === view.seat) return;
    const later = moments
      .slice(n)
      .filter((x) => x.play.seat === seat)
      .map((x) => x.play.tile);
    const hand: Tile[] = [...(deal[seat] ?? []), ...later];
    const lead = m.onTrick[0]?.tile ?? null;
    const legal = legalPlays(hand, lead, contract, { forceTrumpDouble: false });
    if (legal.length <= 1 || !legal.includes(m.play.tile)) return;
    const counts = view.handCounts.map(() => 0);
    const k = knowFrom({ seat, hand, handCounts: counts, contract, high, tricks: m.before, trick: m.onTrick }, rules, {
      sittingOut: view.sittingOut,
      shown: [],
    });
    // The old play takes the first of tiles it rates alike, and this rebuilt hand puts the played tile last: a play
    // tied with another tile counts against the deal. Judging ties as the old play's choice measured no better
    // (3.9% more contracts over the same 4,000 hands against 4.2%) and lost Josh's 84 hand in search-play.test.ts.
    if (quietly(() => strategy.choose(k, legal)) !== m.play.tile) weight *= OFF_POLICY;
  });
  return weight;
}
