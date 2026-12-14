// Which opponent a Nello bidder sits out, where the game lets the bidder pick one (Tennessee 51, RULES-TN51.md 3.1).
//
// The bidder sees only its own hand, which says nothing about how the other tiles lie between the opponents, so the
// auction is all it can go by. What catches a Nello bidder is low tiles: low leads in the suits it holds, and low tiles
// to play under its own leads. A seat that bid has shown trumps and doubles, high tiles that win tricks and can't play
// under the bidder; a seat that passed early has shown a hand of little, and so more of the low tiles. The bidder sits
// out the opponent whose bidding showed least, and keeps the two whose high tiles are least able to catch it.
//
// Measured once, on 3000 seeded deals with bots bidding (the 4763 hands of exposure under 16, each played as a Nello
// with every opponent sitting out in turn): this pick made 36.7% of Nellos, against 34.9% for a fixed or random pick
// and 33.2% for sitting out the opponent that bid highest; where the auction tells the opponents apart, 39.4% against
// 36.4% on average.

import type { Seat } from "../seats.ts";
import { bidValue } from "./bidding.ts";
import type { BidEntry } from "../t42/state.ts";
import { rulesetOf } from "../t42/rulesets.ts";
import type { SeatView } from "../t42/view.ts";
import { note } from "./why.ts";

/** A bid entry's size on bidValue's scale; a pass counts as nothing. */
function entryValue(entry: BidEntry): number {
  return entry.bid === null ? 0 : bidValue(entry.bid);
}

/**
 * How strong `seat`'s bidding showed its hand: its bid; for a pass, the high bid it passed over (a pass over nothing
 * shows least of all); a Nello bid shows a hand of low tiles, the least there is.
 */
function strengthShown(bids: readonly BidEntry[], seat: Seat, minBid: number): number {
  const at = bids.findIndex((e) => e.seat === seat);
  const own = bids[at];
  if (own === undefined) return minBid - 1;
  if (own.bid !== null) return own.bid.nello ? minBid - 2 : bidValue(own.bid);
  return Math.max(minBid - 1, ...bids.slice(0, at).map(entryValue));
}

/** The opponent to sit out of this seat's Nello, from `opponents` (never empty): the one whose bidding showed least. */
export function chooseOpponentOut(view: SeatView, opponents: readonly Seat[]): Seat {
  const { seatRing, minBid } = rulesetOf(view.game);
  // On a tie the first to the bidder's left: seats are dealt alike, so any fixed order serves.
  const fromLeft = [...opponents].sort(
    (a, b) => ((a - view.seat + seatRing.seats) % seatRing.seats) - ((b - view.seat + seatRing.seats) % seatRing.seats),
  );
  const [first, ...rest] = fromLeft;
  if (first === undefined) throw new Error("chooseOpponentOut needs at least one opponent");
  let best = first;
  let bestShown = strengthShown(view.bids, first, minBid);
  for (const seat of rest) {
    const shown = strengthShown(view.bids, seat, minBid);
    if (shown < bestShown) [best, bestShown] = [seat, shown];
  }
  note(`Sat out P${best + 1}: the opponent whose bidding showed least`, {
    opponents: opponents.map((s) => `P${s + 1}`),
  });
  return best;
}
