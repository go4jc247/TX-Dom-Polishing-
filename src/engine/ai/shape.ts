// The features of a hand a bot bids on, for one contract it might name: how many trumps and how many of the top ones,
// doubles outside trump (each a likely trick once trumps are drawn), offs its own double protects, loose offs and the
// count on them, and suits it is out of (so it can trump them). bidding.ts turns these into expected points.

import type { Pip, Tile } from "../tiles.ts";
import { countPoints, DOUBLE_SIX, hasPip, high, isDouble, DOUBLE_SIX_PIPS, tile } from "../tiles.ts";
import type { Contract, Suit } from "../core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../core/contract.ts";

export interface Shape {
  readonly trumps: number;
  /** How many of the highest trumps this hand holds without a gap: they win the first trump leads for sure. */
  readonly topTrumps: number;
  readonly sideDoubles: number;
  /** Offs whose suit's double this hand also holds. */
  readonly coveredOffs: number;
  /** Count on offs nothing protects: the other team is likely to catch it. */
  readonly looseCount: number;
  /** Plain suits with no tile in this hand. */
  readonly voids: number;
  /** All the count in this hand. */
  readonly count: number;
}

function topTrumps(hand: readonly Tile[], c: Contract): number {
  const trumps = DOUBLE_SIX.filter((t) => isTrump(t, c)).sort((a, b) => rankIn(b, "trump", c) - rankIn(a, "trump", c));
  const missing = trumps.findIndex((t) => !hand.includes(t));
  return missing === -1 ? trumps.length : missing;
}

function plainSuits(c: Contract): Pip[] {
  return c.kind === "pip" ? DOUBLE_SIX_PIPS.filter((p) => p !== c.pip) : [...DOUBLE_SIX_PIPS];
}

export function shapeOf(hand: readonly Tile[], c: Contract): Shape {
  const offs = hand.filter((t) => !isTrump(t, c) && !isDouble(t));
  const covered = offs.filter((t) => {
    const double = tile(high(t), high(t));
    return hand.includes(double) && !isTrump(double, c);
  });
  const loose = offs.filter((t) => !covered.includes(t));
  return {
    trumps: hand.filter((t) => isTrump(t, c)).length,
    topTrumps: c.kind === "noTrump" ? 0 : topTrumps(hand, c),
    sideDoubles: hand.filter((t) => isDouble(t) && !isTrump(t, c)).length,
    coveredOffs: covered.length,
    looseCount: loose.reduce((sum, t) => sum + countPoints(t), 0),
    voids: plainSuits(c).filter((p) => !hand.some((t) => !isTrump(t, c) && hasPip(t, p))).length,
    count: hand.reduce((sum, t) => sum + countPoints(t), 0),
  };
}

/** Every suit `t` follows: both of its pips, or only the doubles when they are a suit of their own. */
function suitsFollowed(t: Tile, c: Contract): Suit[] {
  const all: Suit[] = ["doubles", ...DOUBLE_SIX_PIPS];
  return all.filter((s) => follows(t, s, c));
}

/** The bidder leads the first trick: the fewest tiles it doesn't hold that could follow under its best opening lead. */
function openingLeadExposure(hand: readonly Tile[], c: Contract): number {
  const under = (t: Tile): number => {
    const suit = ledSuit(t, c);
    const rank = rankIn(t, suit, c);
    return DOUBLE_SIX.filter((u) => !hand.includes(u) && follows(u, suit, c) && rankIn(u, suit, c) < rank).length;
  };
  return Math.min(...hand.map(under));
}

/**
 * How exposed a hand is in Nello: its opening lead, then the defenders' leads. After the first trick the defenders lead, and the bidder must follow any suit its
 * tiles belong to, by either pip. So for each tile and each suit it follows, count the tiles this hand doesn't hold
 * that lead that suit below it: each is a lead the bidder can't duck under with that tile. Low is good for the bidder.
 */
export function nelloExposure(hand: readonly Tile[], c: Contract): number {
  let exposure = openingLeadExposure(hand, c);
  for (const t of hand) {
    for (const suit of suitsFollowed(t, c)) {
      const rank = rankIn(t, suit, c);
      exposure += DOUBLE_SIX.filter(
        (u) => !hand.includes(u) && ledSuit(u, c) === suit && rankIn(u, suit, c) < rank,
      ).length;
    }
  }
  return exposure;
}
