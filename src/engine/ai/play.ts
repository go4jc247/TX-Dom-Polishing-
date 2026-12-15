// How a bot plays a tile in a trump, doubles or no-trump hand. The bidding team pulls trumps, then cashes its sure
// winners; everyone takes tricks with the cheapest tile that is sure to hold, gives count to a team-mate whose trick is
// safe, and otherwise throws the tile it needs least. Nello is played differently (nello.ts). Seats, teams and tiles
// come from the game's ruleset, so Texas 42's partner and Tennessee 51's two team-mates are played alike.

import { skills } from "./character.ts";
import type { Pip, Tile } from "../tiles.ts";
import { countPoints, high, isDouble, low, tile } from "../tiles.ts";
import type { Contract } from "../core/contract.ts";
import { isTrump } from "../core/contract.ts";
import { opponentsOf } from "../t42/ruleset.ts";
import type { Knowledge } from "./knowledge.ts";
import { onMyTeam, seatsAfterMe, weBid, winningSoFar } from "./knowledge.ts";
import { countOn, couldBeTaken, keepValue, lowest, mightHoldTrump, withMine, wouldLead } from "./reading.ts";
import { note, quietly, tileWord } from "./why.ts";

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

function follow(k: Knowledge, legal: readonly Tile[], deadFirst = true): Tile {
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
    lowest(legal, (t) => (deadFirst ? throwScore(k, t) : costToThrow(k, t))),
    "can't win it: throws the tile it needs least",
  );
}

/**
 * Throwing off on a trick it can't win: the tile it needs least, and for a defender, among tiles it needs no more than
 * each other, the lowest by pips, so its dead tiles go first and what it keeps tells its team-mates true (John, 2026-12-15: his
 * partner threw the 6-0 and 4-0 and kept the useless 1-0 to the end, so John took the 1-0 for the bidder's last off,
 * kept his 6-1 against it and threw the double six the bidder's 6-4 needed).
 */
function throwScore(k: Knowledge, t: Tile): number {
  return costToThrow(k, t) + (weBid(k) ? 0 : (high(t) + low(t)) / 100);
}

/** Notes why `t` was played (why.ts) and answers it. */
function said(t: Tile, why: string): Tile {
  note(`${tileWord(t)}: ${why}`);
  return t;
}

/**
 * John's discard signal (Tennessee 51): a team-mate of the bidder who can't follow the bidder's trump lead and has no
 * count to give tells the bidder about its doubles. Holding a double and another tile of that suit, it throws the
 * lowest such tile, the double's number its high end. Otherwise it throws a tile it holds neither double for, best one
 * whose high double is already gone, so the throw can't be read as a double it hasn't got. Count still comes first:
 * signalling before giving count made 5% fewer bids (John's off check, 2026-12-10). And only cheaply: the signal tile
 * must be one of the two the old play would throw first, never a high tile kept for later (John, 2026-12-14; over
 * 4,000 hands the full signal made 8 fewer bids in 550, this one 1 fewer, 87% of the signals still sent).
 */
function signals(k: Knowledge, legal: readonly Tile[]): boolean {
  const lead = k.trick[0];
  if (lead === undefined || lead.seat !== k.bidder || k.me === k.bidder || !onMyTeam(k, k.bidder)) return false;
  if (!isTrump(lead.tile, k.contract) || legal.some((t) => isTrump(t, k.contract))) return false;
  return !legal.some((t) => countPoints(t) > 0);
}

function signal(k: Knowledge, legal: readonly Tile[]): Tile | null {
  if (!signals(k, legal)) return null;
  const plain = legal.filter((t) => !isDouble(t));
  const holds = (p: Pip): boolean => k.hand.includes(tile(p, p));
  // Every honest signal: a tile whose high end is a double it holds ("I have this double"), or one it holds neither
  // double of ("I have neither"). John (2026-12-14): of those, throw the one that hurts the hand least.
  const honest = plain.filter((t) => holds(high(t)) || !holds(low(t)));
  const sent = cheapest(k, legal, honest);
  if (sent !== null) noteSignal(sent, holds(high(sent)), k.played.has(tile(high(sent), high(sent))));
  return sent;
}

/** Why the team-mate threw its tile: the signal it sends the bidder (why.ts; R-087). */
function noteSignal(t: Tile, shows: boolean, highGone: boolean): void {
  const [h, l] = [high(t), low(t)];
  const says = shows
    ? `I hold the ${h}-${h}`
    : highGone || h === l
      ? `I hold no ${l}-${l}`
      : `I hold neither the ${h}-${h} nor the ${l}-${l}`;
  note(`${tileWord(t)}: signals the bidder, "${says}"`, { signal: tileWord(t), shows: shows ? `${h}-${h}` : null });
}

/** How far down the old play's throwing order a signal tile may be: its first or second choice. */
const SIGNAL_RANK = 2;

/** Of `signals`, the one the old play would throw soonest from `legal`, if first or second; else null, no signal. */
function cheapest(k: Knowledge, legal: readonly Tile[], signals: readonly Tile[]): Tile | null {
  const left = [...legal];
  for (let rank = 1; rank <= SIGNAL_RANK && left.length > 0; rank++) {
    const next = quietly(() => follow(k, left));
    if (signals.includes(next)) return next;
    left.splice(left.indexOf(next), 1);
  }
  return null;
}

/** Call for the trump double only when `hand` doesn't hold it: calling then forces it out on the first trick. */
export function callsForDouble(hand: readonly Tile[], c: Contract | null): boolean {
  const double = c?.kind === "pip" ? tile(c.pip, c.pip) : null;
  return double !== null && !hand.includes(double);
}

export const trumpPlay: PlayStrategy = {
  choose: (k, legal) => (k.trick.length === 0 ? lead(k, legal) : follow(k, legal)),
};

/** The trump play a table's bots use: signalling (signalPlay) when its options turn the bot signal on (R-087). */
export function tablePlay(options: { readonly botSignal: boolean }): PlayStrategy {
  return options.botSignal && skills().team >= 6 ? signalPlay : trumpPlay;
}

/** Tennessee 51's trump play: the old play, with the bidder's team-mates signalling their doubles (`signal`). */
export const signalPlay: PlayStrategy = {
  choose: (k, legal) => (k.trick.length === 0 ? lead(k, legal) : (signal(k, legal) ?? follow(k, legal))),
};

/**
 * The play a bot expects of the other seats when it weighs the deals by their plays (search-play.ts, lead-read.ts): the
 * table's play, but a defender's throw-off by need alone, not dead tiles first. A person's throws keep no such order,
 * and weighing by it moved the deals a bot solves away from the plays it was tested on.
 */
export function readPlay(options: { readonly botSignal: boolean }): PlayStrategy {
  const table = tablePlay(options);
  return {
    choose: (k, legal) =>
      k.trick.length === 0 ? lead(k, legal) : (signalsNow(table, k, legal) ?? follow(k, legal, false)),
  };
}

const signalsNow = (table: PlayStrategy, k: Knowledge, legal: readonly Tile[]): Tile | null =>
  table === signalPlay ? signal(k, legal) : null;
