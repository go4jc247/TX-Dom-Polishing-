// The features of a hand a bot bids on, for one contract it might name: how many trumps and how many of the top ones,
// doubles outside trump (each a likely trick once trumps are drawn), offs its own double protects, loose offs and the
// count on them, and suits it is out of (so it can trump them). bidding.ts turns these into expected points. The set
// (double-six or double-seven) decides which tiles and suits there are, so each game passes its own.

import type { Pip, Tile } from "../tiles.ts";
import { countPoints, hasPip, high, isDouble, low, tile } from "../tiles.ts";
import type { Contract, Suit } from "../core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../core/contract.ts";
import type { Ruleset } from "../t42/ruleset.ts";

/** The set a game is played with: its tiles, and the pips that are its suits. */
export type TileSet = Pick<Ruleset, "tiles" | "pips">;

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

function topTrumps(set: TileSet, hand: readonly Tile[], c: Contract): number {
  const trumps = set.tiles.filter((t) => isTrump(t, c)).sort((a, b) => rankIn(b, "trump", c) - rankIn(a, "trump", c));
  const missing = trumps.findIndex((t) => !hand.includes(t));
  return missing === -1 ? trumps.length : missing;
}

function plainSuits(set: TileSet, c: Contract): Pip[] {
  return c.kind === "pip" ? set.pips.filter((p) => p !== c.pip) : [...set.pips];
}

export function shapeOf(set: TileSet, hand: readonly Tile[], c: Contract): Shape {
  const offs = hand.filter((t) => !isTrump(t, c) && !isDouble(t));
  const covered = offs.filter((t) => {
    const double = tile(high(t), high(t));
    return hand.includes(double) && !isTrump(double, c);
  });
  const loose = offs.filter((t) => !covered.includes(t));
  return {
    trumps: hand.filter((t) => isTrump(t, c)).length,
    topTrumps: c.kind === "noTrump" ? 0 : topTrumps(set, hand, c),
    sideDoubles: hand.filter((t) => isDouble(t) && !isTrump(t, c)).length,
    coveredOffs: covered.length,
    looseCount: loose.reduce((sum, t) => sum + countPoints(t), 0),
    voids: plainSuits(set, c).filter((p) => !hand.some((t) => !isTrump(t, c) && hasPip(t, p))).length,
    count: hand.reduce((sum, t) => sum + countPoints(t), 0),
  };
}

/** Every suit `t` follows in a hand with no trump: its pips, or only the doubles when they are a suit of their own. */
export function suitsFollowed(t: Tile, c: Contract): Suit[] {
  const all: Suit[] = ["doubles", ...new Set([high(t), low(t)])];
  return all.filter((s) => follows(t, s, c));
}

/** The bidder leads the first trick: the fewest tiles it doesn't hold that could follow under its best opening lead. */
function openingLeadExposure(set: TileSet, hand: readonly Tile[], c: Contract): number {
  const under = (t: Tile): number => {
    const suit = ledSuit(t, c);
    const rank = rankIn(t, suit, c);
    return set.tiles.filter((u) => !hand.includes(u) && follows(u, suit, c) && rankIn(u, suit, c) < rank).length;
  };
  return Math.min(...hand.map(under));
}

/**
 * How exposed a hand is in Nello: its opening lead, then the defenders' leads. After the first trick the defenders
 * lead, and the bidder must follow any suit its tiles belong to, by either pip. So for each tile and each suit it
 * follows, count the tiles this hand doesn't hold that lead that suit below it: each is a lead the bidder can't duck
 * under with that tile. Low is good for the bidder.
 */
export function nelloExposure(set: TileSet, hand: readonly Tile[], c: Contract): number {
  let exposure = openingLeadExposure(set, hand, c);
  for (const t of hand) {
    for (const suit of suitsFollowed(t, c)) {
      const rank = rankIn(t, suit, c);
      exposure += set.tiles.filter(
        (u) => !hand.includes(u) && ledSuit(u, c) === suit && rankIn(u, suit, c) < rank,
      ).length;
    }
  }
  return exposure;
}
