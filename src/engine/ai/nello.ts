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

/** How high a tile is within its own suit, with the pip total as a tie-break. */
function height(k: Knowledge, t: Tile): number {
  return rankIn(t, ledSuit(t, k.contract), k.contract) * 20 + high(t) + low(t);
}

/** Unseen tiles a defender might hold that are below `t` in its suit: each one lets a defender duck under it. */
function ducksUnder(k: Knowledge, t: Tile): number {
  const suit = ledSuit(t, k.contract);
  const rank = rankIn(t, suit, k.contract);
  const defenders = seatsOf(k.rules.seatRing).filter((s) => s !== k.me && !k.sittingOut.includes(s));
  return k.unseen.filter(
    (u) =>
      follows(u, suit, k.contract) && rankIn(u, suit, k.contract) < rank && defenders.some((s) => couldHold(k, s, u)),
  ).length;
}

/** The bidder leads the tile the defenders are least able to duck under, and otherwise plays its highest safe tile. */
function bidderChoice(k: Knowledge, legal: readonly Tile[]): Tile {
  if (k.trick.length === 0) return lowest(legal, (t) => ducksUnder(k, t) * 100 + height(k, t));
  const losing = legal.filter((t) => !wouldLead(k, t));
  return lowest(losing.length > 0 ? losing : legal, (t) => -height(k, t));
}

function bidderMightHold(k: Knowledge, t: Tile): boolean {
  const suit = ledSuit(t, k.contract);
  return k.unseen.some((u) => follows(u, suit, k.contract) && couldHold(k, k.bidder, u));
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

function defenderLead(k: Knowledge, legal: readonly Tile[]): Tile {
  return lowest(legal, (t) => (bidderMightHold(k, t) ? 0 : 1000) + height(k, t));
}

export const nelloPlay: PlayStrategy = {
  choose: (k, legal) => {
    if (k.me === k.bidder) return bidderChoice(k, legal);
    const lead = k.trick[0]?.tile;
    return lead === undefined ? defenderLead(k, legal) : defenderChoice(k, legal, lead);
  },
};
