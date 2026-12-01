// What the bidding side plays for, as the solver counts it. Each objective becomes a measure the bidding side tries to
// reach from the tricks still to play: points for a points bid, tricks taken for a mark bid (84: every trick), tricks
// lost by the bidder for a Nello. The measure is plain data per seat, so the search never asks which kind it is.

import type { Seat, SeatRing } from "../../seats.ts";

export type Objective =
  /** The bidder's team ends the hand with at least `target` points. */
  | { readonly kind: "points"; readonly target: number }
  /** The bidder's team takes every trick (a mark bid: 84 in Texas 42). */
  | { readonly kind: "allTricks" }
  /** The bidder takes no trick (Nello, either way of playing the doubles). */
  | { readonly kind: "nello" };

export interface Measure {
  /** Per seat: 1 when the seat plays for the measure (the bidding side), else 0. */
  readonly favoured: Uint8Array;
  /** Per seat: 1 when a trick that seat takes adds to the measure. */
  readonly scores: Uint8Array;
  /** A trick that adds to the measure adds 1, plus its count when the measure is points. */
  readonly countsPoints: boolean;
}

/** The facts about the hand so far that an objective reads. */
export interface Standing {
  readonly seatRing: SeatRing;
  readonly bidder: Seat;
  /** Points each side has taken so far, by side (`seatRing.sideOf`). */
  readonly points: readonly number[];
}

function perSeat(ring: SeatRing, pick: (seat: Seat) => boolean): Uint8Array {
  return Uint8Array.from({ length: ring.seats }, (_, s) => (pick(s as Seat) ? 1 : 0));
}

export function measureOf(objective: Objective, standing: Standing): Measure {
  const { seatRing, bidder } = standing;
  const ours = (seat: Seat): boolean => seatRing.sideOf(seat) === seatRing.sideOf(bidder);
  if (objective.kind === "nello")
    return {
      favoured: perSeat(seatRing, (s) => s === bidder),
      scores: perSeat(seatRing, (s) => s !== bidder),
      countsPoints: false,
    };
  const team = perSeat(seatRing, ours);
  return {
    favoured: team,
    scores: team,
    countsPoints: objective.kind === "points",
  };
}

/**
 * What the measure must still gain from the tricks left for the objective to be met (Infinity when it already
 * failed): the points missing from the target, or every trick left when no trick may be lost.
 */
export function stillNeeded(objective: Objective, standing: Standing, tricksLeft: number): number {
  const { seatRing, bidder, points } = standing;
  const ours = points[seatRing.sideOf(bidder)] ?? 0;
  const theirs = points.reduce((sum, p) => sum + p, 0) - ours;
  if (objective.kind === "points") return objective.target - ours;
  const lost = objective.kind === "nello" ? ours > 0 : theirs > 0;
  return lost ? Infinity : tricksLeft;
}
