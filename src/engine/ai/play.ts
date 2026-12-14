// How a bot plays a tile in a trump, doubles or no-trump hand. The bidding team pulls trumps, then cashes its sure
// winners; everyone takes tricks with the cheapest tile that is sure to hold, gives count to a team-mate whose trick is
// safe, and otherwise throws the tile it needs least. Nello is played differently (nello.ts). Seats, teams and tiles
// come from the game's ruleset, so Texas 42's partner and Tennessee 51's two team-mates are played alike.

import type { Tile } from "../tiles.ts";
import { countPoints, tile } from "../tiles.ts";
import type { Contract } from "../core/contract.ts";
import { isTrump } from "../core/contract.ts";
import { opponentsOf } from "../t42/ruleset.ts";
import type { Knowledge } from "./knowledge.ts";
import { onMyTeam, seatsAfterMe, weBid, winningSoFar } from "./knowledge.ts";
import { countOn, couldBeTaken, keepValue, lowest, mightHoldTrump, withMine, wouldLead } from "./reading.ts";
import { note, tileWord } from "./why.ts";

export interface PlayStrategy {
  /** The tile to play, from `legal` (never empty). */
  choose(k: Knowledge, legal: readonly Tile[]): Tile;
}

/** Throwing it gives the other team its count: weigh count heavily against everything else. */
function costToThrow(k: Knowledge, t: Tile): number {
  return countPoints(t) * 4 + keepValue(k, t);
}

/** Feeding a trick a team-mate will take: most count first, then the tile needed least. */
function smearScore(k: Knowledge, t: Tile): number {
  return -countPoints(t) * 10 + keepValue(k, t);
}

/** Taking a trick: keep the cheap win, but a winner that carries count banks it. */
function winScore(k: Knowledge, t: Tile): number {
  return keepValue(k, t) - countPoints(t) * 3;
}

export function opponentsMayHoldTrump(k: Knowledge): boolean {
  return k.contract.kind !== "noTrump" && opponentsOf(k.rules, k.me).some((s) => mightHoldTrump(k, s));
}

/** The tiles in `legal` that would win the trick now and that nobody still to play on the other side could take. */
export function sureWinners(k: Knowledge, legal: readonly Tile[]): Tile[] {
  return legal.filter((t) => wouldLead(k, t) && !couldBeTaken(k, withMine(k, t)));
}

/** The bidding team draws the other team's trumps before anything else: they would trump its winners. */
function pullTrump(k: Knowledge, legal: readonly Tile[], sure: readonly Tile[]): Tile | null {
  if (!weBid(k) || !opponentsMayHoldTrump(k)) return null;
  const trumps = legal.filter((t) => isTrump(t, k.contract));
  if (trumps.length === 0) return null;
  const sureTrump = sure.filter((t) => isTrump(t, k.contract));
  if (sureTrump.length > 0)
    return said(
      lowest(sureTrump, (t) => -keepValue(k, t)),
      "pulls trump with a sure winner",
    );
  // Without the top trump the bidder still leads trump, cheaply, to flush the higher ones out.
  return k.me === k.bidder
    ? said(
        lowest(trumps, (t) => costToThrow(k, t)),
        "leads a low trump to flush out the higher ones",
      )
    : null;
}

function lead(k: Knowledge, legal: readonly Tile[]): Tile {
  const sure = sureWinners(k, legal);
  const pulled = pullTrump(k, legal, sure);
  if (pulled !== null) return pulled;
  if (sure.length > 0)
    return said(
      lowest(sure, (t) => winScore(k, t)),
      "cashes a sure winner",
    );
  const nonTrump = legal.filter((t) => !isTrump(t, k.contract));
  return said(
    lowest(nonTrump.length > 0 ? nonTrump : legal, (t) => costToThrow(k, t)),
    "no sure winner: leads the tile it needs least",
  );
}

/** Spending a trump on a trick with nothing in it is a waste while trumps are short and the hand is young. */
function worthTrumping(k: Knowledge, t: Tile): boolean {
  if (!isTrump(t, k.contract) || countOn(k.trick) > 0 || k.hand.length <= 2) return true;
  return k.hand.filter((h) => isTrump(h, k.contract)).length >= 3;
}

function follow(k: Knowledge, legal: readonly Tile[]): Tile {
  const winning = winningSoFar(k);
  const teamMateHasIt = winning !== null && onMyTeam(k, winning.seat);
  if (teamMateHasIt && !couldBeTaken(k, k.trick))
    return said(
      lowest(legal, (t) => smearScore(k, t)),
      "team-mate has the trick safe: gives it count",
    );
  const sure = sureWinners(k, legal).filter((t) => teamMateHasIt || worthTrumping(k, t));
  if (sure.length > 0)
    return said(
      lowest(sure, (t) => winScore(k, t)),
      "takes the trick with its cheapest sure winner",
    );
  const teamMateStillToPlay = seatsAfterMe(k).some((s) => onMyTeam(k, s));
  const worthFighting = countOn(k.trick) >= 5 && !teamMateHasIt && !teamMateStillToPlay;
  const winners = legal.filter((t) => wouldLead(k, t));
  if (worthFighting && winners.length > 0)
    return said(
      lowest(winners, (t) => -keepValue(k, t)),
      "fights for a trick with count, no help to come",
    );
  return said(
    lowest(legal, (t) => costToThrow(k, t)),
    "can't win it: throws the tile it needs least",
  );
}

/** Notes why `t` was played (why.ts) and answers it. */
function said(t: Tile, why: string): Tile {
  note(`${tileWord(t)}: ${why}`);
  return t;
}

/** Call for the trump double only when `hand` doesn't hold it: calling then forces it out on the first trick. */
export function callsForDouble(hand: readonly Tile[], c: Contract | null): boolean {
  const double = c?.kind === "pip" ? tile(c.pip, c.pip) : null;
  return double !== null && !hand.includes(double);
}

export const trumpPlay: PlayStrategy = {
  choose: (k, legal) => (k.trick.length === 0 ? lead(k, legal) : follow(k, legal)),
};
