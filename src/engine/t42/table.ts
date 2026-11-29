// The Texas 42 table: four seats, partners sitting opposite, so seats 0 and 2 are team 0 and seats 1 and 3 team 1.

import type { Seat, Table } from "../seats.ts";
import { nextSeat, seatAt, seatsOf, teamOf } from "../seats.ts";

export const TABLE: Table = { seats: 4, sideOf: teamOf };

export const SEATS: readonly Seat[] = seatsOf(TABLE);

export function partnerOf(seat: Seat): Seat {
  return seatAt(TABLE, seat + 2);
}

/** The next seat to the left, passing over `sittingOut` (the partner who sits out a Nello hand). */
export function seatAfter(seat: Seat, sittingOut: Seat | null = null): Seat {
  return nextSeat(TABLE, seat, sittingOut === null ? [] : [sittingOut]);
}
