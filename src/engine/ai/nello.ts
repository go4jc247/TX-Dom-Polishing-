// How a bot plays a Nello hand. The bidder must lose every trick, so it ducks under whatever is winning and throws
// its dangerous high tiles whenever it can't follow. The defenders want the bidder to take a trick: they lead low,
// play under the bidder, and never take a trick the bidder is winning if they can help it.

import { seatsOf } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { high, low } from "../tiles.ts";
import { follows, ledSuit, rankIn } from "../core/contract.ts";
import type { Knowledge } from "./knowledge.ts";
import { couldHold, seatsAfterMe, winningSoFar } from "./knowledge.ts";
import type { PlayStrategy } from "./play.ts";
import { lowest, wouldLead } from "./reading.ts";
import { suitsFollowed } from "./shape.ts";
import { note, tileWord } from "./why.ts";

/** How high a tile is within its own suit, with the pip total as a tie-break. */
function height(k: Knowledge, t: Tile): number {
  return rankIn(t, ledSuit(t, k.contract), k.contract) * 20 + high(t) + low(t);
}

/** Unseen tiles a defender might hold that `matches` picks out. */
function defendersMayHold(k: Knowledge, matches: (u: Tile) => boolean): number {
  const defenders = seatsOf(k.rules.seatRing).filter((s) => s !== k.me && !k.sittingOut.includes(s));
  return k.unseen.filter((u) => matches(u) && defenders.some((s) => couldHold(k, s, u))).length;
}

/** Unseen tiles a defender might hold that are below `t` in its suit: each one lets a defender duck under it. */
function ducksUnder(k: Knowledge, t: Tile): number {
  const suit = ledSuit(t, k.contract);
  const rank = rankIn(t, suit, k.contract);
  return defendersMayHold(k, (u) => follows(u, suit, k.contract) && rankIn(u, suit, k.contract) < rank);
}

/** Whether a defender might hold a tile above `t` in its suit; if none can, leading `t` takes the trick for sure. */
function canBeOvertaken(k: Knowledge, t: Tile): boolean {
  const suit = ledSuit(t, k.contract);
  const rank = rankIn(t, suit, k.contract);
  return defendersMayHold(k, (u) => follows(u, suit, k.contract) && rankIn(u, suit, k.contract) > rank) > 0;
}

/**
 * How likely `t` is to take a trick later: for every suit it must follow (both its pips, or only the doubles when they
 * are a suit of their own), the leads a defender might make in that suit below it. It is the live form of shape.ts's
 * nelloExposure, so a double that is the top of its pip suit, and one that is high among the doubles, both count.
 */
function danger(k: Knowledge, t: Tile): number {
  let leads = 0;
  for (const suit of suitsFollowed(t, k.contract)) {
    const rank = rankIn(t, suit, k.contract);
    leads += defendersMayHold(k, (u) => ledSuit(u, k.contract) === suit && rankIn(u, suit, k.contract) < rank);
  }
  return leads;
}

/** A sure winner is the worst lead of all; a lead the defenders can't duck under is the best. */
const SURE_WINNER = 10_000;

/**
 * The bidder leads the tile the defenders are least able to duck under, never one no defender can overtake. Following
 * or throwing off, it keeps the tiles that are safe and plays its most dangerous tile that loses the trick.
 */
function bidderChoice(k: Knowledge, legal: readonly Tile[]): Tile {
  if (k.trick.length === 0) {
    return lowest(legal, (t) => (canBeOvertaken(k, t) ? 0 : SURE_WINNER) + ducksUnder(k, t) * 100 + height(k, t));
  }
  const losing = legal.filter((t) => !wouldLead(k, t));
  return lowest(losing.length > 0 ? losing : legal, (t) => -(danger(k, t) * 1000 + height(k, t)));
}

/** Unseen tiles the bidder might hold that follow `t`'s suit, below it and above it. */
function bidderMightHold(k: Knowledge, t: Tile): { below: number; above: number } {
  const suit = ledSuit(t, k.contract);
  const rank = rankIn(t, suit, k.contract);
  const following = k.unseen.filter((u) => follows(u, suit, k.contract) && couldHold(k, k.bidder, u));
  const below = following.filter((u) => rankIn(u, suit, k.contract) < rank).length;
  return { below, above: following.length - below };
}

/**
 * A defender leads low into a suit the bidder may hold. Following suit with the bidder still to play, it plays low so
 * the bidder can't duck under; once the bidder is winning, it stays under the bidder. Otherwise the tile can't change
 * who takes the trick, so it sheds its highest and keeps the low tiles it needs to play under the bidder later.
 */
function defenderChoice(k: Knowledge, legal: readonly Tile[], lead: Tile): Tile {
  const shedHighest = (tiles: readonly Tile[]): Tile => lowest(tiles, (t) => -height(k, t));
  const following = legal.some((t) => follows(t, ledSuit(lead, k.contract), k.contract));
  if (!following) return shedHighest(legal);
  if (seatsAfterMe(k).includes(k.bidder)) return lowest(legal, (t) => (wouldLead(k, t) ? 1000 : 0) + height(k, t));
  const under = legal.filter((t) => !wouldLead(k, t));
  const bidderWinning = winningSoFar(k)?.seat === k.bidder;
  return shedHighest(bidderWinning && under.length > 0 ? under : legal);
}

/**
 * A defender leads into a suit where the bidder might hold a tile above the lead, and, among those, the lead the
 * bidder is least able to duck under: with doubles their own suit, the lowest double the defenders hold catches every
 * higher double the bidder has.
 */
function defenderLead(k: Knowledge, legal: readonly Tile[]): Tile {
  return lowest(legal, (t) => {
    const { below, above } = bidderMightHold(k, t);
    return (above > 0 ? 0 : 1000) + below * 20 + height(k, t);
  });
}

export const nelloPlay: PlayStrategy = {
  choose: (k, legal) => {
    const lead = k.trick[0]?.tile;
    if (k.me === k.bidder) {
      const t = bidderChoice(k, legal);
      note(`${tileWord(t)}: in Nello, the tile least likely to take a trick`);
      return t;
    }
    const t = lead === undefined ? defenderLead(k, legal) : defenderChoice(k, legal, lead);
    note(
      `${tileWord(t)}: defending Nello, ${lead === undefined ? "leads where the bidder may be caught" : "plays to make the bidder win a trick"}`,
    );
    return t;
  },
};
