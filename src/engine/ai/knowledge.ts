// What a bot can work out from its seat's view during play: which tiles are gone, which it can't see, and which suits
// each seat has shown it is out of (a seat that didn't follow the led suit has none of it left). Everything here comes
// from the view alone, so a bot knows no more than a human in that seat could.

import type { PerSeat, Seat } from "../seats.ts";
import { atSeat, teamOf } from "../seats.ts";
import { partnerOf, seatAfter, TABLE } from "../t42/table.ts";
import type { Tile } from "../tiles.ts";
import { DOUBLE_SIX } from "../tiles.ts";
import type { Contract, Play, Suit } from "../core/contract.ts";
import { follows, ledSuit, trickWinner } from "../core/contract.ts";
import type { SeatView } from "../t42/view.ts";

export interface Knowledge {
  readonly me: Seat;
  readonly hand: readonly Tile[];
  readonly contract: Contract;
  readonly bidder: Seat;
  /** The bidder's partner in a Nello hand, who plays no tiles. */
  readonly sittingOut: readonly Seat[];
  readonly trick: readonly Play[];
  /** Tiles nobody can play any more: every tile in a finished trick or on the table now. */
  readonly played: ReadonlySet<Tile>;
  /** Tiles neither played nor in this seat's hand: another seat holds each one (in Nello, perhaps the seat sitting out). */
  readonly unseen: readonly Tile[];
  /** The suits each seat has shown it holds none of. */
  readonly voids: PerSeat<ReadonlySet<Suit>>;
}

function allPlays(view: SeatView): Play[][] {
  return [...view.tricks.map((t) => [...t.plays]), [...view.trick]];
}

function findVoids(view: SeatView, contract: Contract): PerSeat<ReadonlySet<Suit>> {
  const voids: PerSeat<Set<Suit>> = view.handCounts.map(() => new Set());
  for (const plays of allPlays(view)) {
    const [lead, ...rest] = plays;
    if (lead === undefined) continue;
    const suit = ledSuit(lead.tile, contract);
    for (const p of rest) if (!follows(p.tile, suit, contract)) atSeat(voids, p.seat).add(suit);
  }
  return voids;
}

/** What `view`'s seat knows; only meaningful while a hand is played (there is a contract and a bidder). */
export function know(view: SeatView): Knowledge {
  const { contract, high } = view;
  if (contract === null || high === null) throw new Error("know() needs a hand in play");
  const played = new Set(allPlays(view).flatMap((plays) => plays.map((p) => p.tile)));
  const mine = new Set(view.hand);
  return {
    me: view.seat,
    hand: view.hand,
    contract,
    bidder: high.seat,
    sittingOut: view.sittingOut,
    trick: view.trick,
    played,
    unseen: DOUBLE_SIX.filter((t) => !played.has(t) && !mine.has(t)),
    voids: findVoids(view, contract),
  };
}

/** Whether `seat` might hold `tile`: nobody else is known to hold it and the seat hasn't shown it is out of its suit. */
export function couldHold(k: Knowledge, seat: Seat, tile: Tile): boolean {
  if (seat === k.me || !k.unseen.includes(tile)) return false;
  for (const suit of atSeat(k.voids, seat)) if (follows(tile, suit, k.contract)) return false;
  return true;
}

/** The unseen tiles `seat` might hold. */
export function possibleTiles(k: Knowledge, seat: Seat): Tile[] {
  return k.unseen.filter((t) => couldHold(k, seat, t));
}

/** The seats still to play on the current trick after this seat, in order (the sitting-out partner never plays). */
export function seatsAfterMe(k: Knowledge): Seat[] {
  const inPlay = TABLE.seats - k.sittingOut.length;
  const later: Seat[] = [];
  let seat = k.me;
  for (let left = inPlay - k.trick.length - 1; left > 0; left--) {
    seat = seatAfter(seat, k.sittingOut);
    later.push(seat);
  }
  return later;
}

export function onMyTeam(k: Knowledge, seat: Seat): boolean {
  return teamOf(seat) === teamOf(k.me);
}

/** Whether the bidder is this seat or its partner. */
export function weBid(k: Knowledge): boolean {
  return k.bidder === k.me || k.bidder === partnerOf(k.me);
}

/** The play winning the current trick so far, or null before the lead. */
export function winningSoFar(k: Knowledge): Play | null {
  return k.trick.length === 0 ? null : trickWinner(k.trick, k.contract);
}
