// The throw of a Texas Moon player against an open bid, by playing out the bidder's likely hands (John's bug report,
// 2026-12-14). A tile that catches nothing may still protect one that does, and that one another: the 3-1 takes the
// 1-1 so the 5-1 can take the 5-5 so the 5-4 survives to catch the 4-1. Rather than sort tiles into catchers and
// protectors, the bot tries each throw against each of the bidder's likely hands (bidder-read.ts): the bidder leads
// in the order that costs this player most, and the player follows as well as it can. The throw that keeps the best
// chance of the tricks the set needs is made; on a tie the dead tiles go first (throw.ts).

import type { Tile } from "../../tiles.ts";
import type { Contract } from "../../core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../../core/contract.ts";
import { MOON_HAND_SIZE } from "../../moon/state.ts";
import type { MoonView } from "../../moon/view.ts";
import type { Knowledge } from "../knowledge.ts";
import type { WeightedDeal } from "./bidder-read.ts";

/** Whether `x`, played to the lead `u`, takes the trick from it. */
function beats(c: Contract, x: Tile, u: Tile): boolean {
  const suit = ledSuit(u, c);
  if (follows(x, suit, c)) return rankIn(x, suit, c) > rankIn(u, suit, c);
  return suit !== "trump" && isTrump(x, c);
}

/** The tiles of `hand` that may be played to the lead `u`: those following its suit, or any when none do. */
function answers(c: Contract, hand: readonly Tile[], u: Tile): readonly Tile[] {
  const suit = ledSuit(u, c);
  const followers = hand.filter((t) => follows(t, suit, c));
  return followers.length > 0 ? followers : hand;
}

/**
 * The most tricks `mine` can take, up to `enough`, when the bidder holds `theirs` and leads every trick in the order
 * worst for it, and it follows suit when it can, with whichever tile serves it best. (Counting the other player's
 * tiles too set more of the hands it lost, but was too slow on a phone and lost more overall: John, 2026-12-14.)
 */
export function tricksAgainst(
  c: Contract,
  theirs: readonly Tile[],
  mine: readonly Tile[],
  enough = MOON_HAND_SIZE,
): number {
  const memo = new Map<string, number>();
  // More than `cap` tricks are worth nothing more: a line that takes them needs no more search, nor does a lead that
  // holds the player to none.
  const go = (b: readonly Tile[], m: readonly Tile[], cap: number): number => {
    if (b.length === 0 || m.length === 0 || cap <= 0) return 0;
    const key = `${b.join()}|${m.join()}|${cap}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    let worst = Infinity;
    for (const u of b) {
      worst = Math.min(worst, bestAnswer(u, b, m, cap));
      if (worst <= 0) break;
    }
    memo.set(key, worst);
    return worst;
  };
  /** The most tricks the player takes when the bidder leads `u`, answering with its best tile. */
  const bestAnswer = (u: Tile, b: readonly Tile[], m: readonly Tile[], cap: number): number => {
    const rest = b.filter((t) => t !== u);
    let best = -Infinity;
    for (const x of answers(c, m, u)) {
      const won = beats(c, x, u) ? 1 : 0;
      best = Math.max(
        best,
        won +
          go(
            rest,
            m.filter((t) => t !== x),
            cap - won,
          ),
      );
      if (best >= cap) break;
    }
    return best;
  };
  return go(theirs, mine, enough);
}

/** How many more tricks the bidder's opponents need to set the bid; 0 when it is already decided. */
function tricksToSet(view: MoonView, k: Knowledge): number {
  const bid = view.high?.bid;
  if (bid === undefined || bid === null) return 0;
  const lost = view.tricks.filter((t) => t.winner !== k.bidder).length;
  return Math.max(0, MOON_HAND_SIZE - bid.tricks + 1 - lost);
}

/**
 * The tiles of `legal` whose throw keeps the best weighted chance of the tricks the set needs, over the bidder's
 * likely hands (`deals`, from bidder-read.ts); null when this can't be judged (the bidder has yet to play to the
 * trick, or nothing can be read).
 */
export function bestThrows(
  view: MoonView,
  k: Knowledge,
  legal: readonly Tile[],
  deals: readonly WeightedDeal[],
): Tile[] | null {
  const need = tricksToSet(view, k);
  if (need === 0 || k.contract === null || !k.trick.some((p) => p.seat === k.bidder)) return null;
  if (deals.length === 0) return null;
  const c = k.contract;
  const scores = legal.map((t) => {
    const mine = k.hand.filter((h) => h !== t);
    let score = 0;
    for (const { deal, weight } of deals) score += weight * tricksAgainst(c, deal[k.bidder] ?? [], mine, need);
    return score;
  });
  const top = Math.max(...scores);
  return legal.filter((_, i) => (scores[i] ?? -Infinity) >= top - 1e-9);
}
