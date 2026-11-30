// What sets one partnership game apart from another. Texas 42 and Tennessee 51 are the same game with other numbers
// (docs/PLAN-TN51-MOON.md): the auction, contracts, play and scoring in this folder play either, reading its numbers
// from the game's ruleset. A state names its game, and `rulesets.ts` finds the ruleset for it.

import type { Seat, SeatRing } from "../seats.ts";
import { seatsOf } from "../seats.ts";
import type { Pip, Tile } from "../tiles.ts";
import { DOUBLE_SIX, DOUBLE_SIX_PIPS } from "../tiles.ts";
import { T42_SEAT_RING } from "./table.ts";

/** The games played by these rules. */
export type PartnershipGameId = "t42" | "tn51";

export interface Ruleset {
  readonly game: PartnershipGameId;
  /** The seats, and the teams of alternate seats. */
  readonly seatRing: SeatRing;
  /** The set, all of it dealt, the same number of tiles to every seat. */
  readonly tiles: readonly Tile[];
  /** The pips a bid winner may name as trump. */
  readonly pips: readonly Pip[];
  /** Tiles in each hand, and so tricks in a hand. */
  readonly handSize: number;
  readonly minBid: number;
  /** Every point in a hand (one per trick, plus the count): the top point bid, and what a mark bid is played for. */
  readonly allPoints: number;
  /** In Nello the bidder picks one opponent to sit out too; otherwise only the bidder's team-mates sit out. */
  readonly nelloOpponentSitsOut: boolean;
}

export const T42: Ruleset = {
  game: "t42",
  seatRing: T42_SEAT_RING,
  tiles: DOUBLE_SIX,
  pips: DOUBLE_SIX_PIPS,
  handSize: 7,
  minBid: 30,
  allPoints: 42,
  nelloOpponentSitsOut: false,
};

/** The other seats on `seat`'s team. */
export function teamMatesOf(rules: Ruleset, seat: Seat): Seat[] {
  const { seatRing } = rules;
  return seatsOf(seatRing).filter((s) => s !== seat && seatRing.sideOf(s) === seatRing.sideOf(seat));
}

/** The seats on the other team from `seat`. */
export function opponentsOf(rules: Pick<Ruleset, "seatRing">, seat: Seat): Seat[] {
  const { seatRing } = rules;
  return seatsOf(seatRing).filter((s) => seatRing.sideOf(s) !== seatRing.sideOf(seat));
}
