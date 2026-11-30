// The Texas 42 table: its seat ring of four seats, partners sitting opposite, so seats 0 and 2 are team 0 and seats 1
// and 3 team 1.

import type { Seat, SeatRing } from "../seats.ts";
import { nextSeat, seatAt, seatsOf, teamOf } from "../seats.ts";

export const T42_SEAT_RING: SeatRing = { seats: 4, sideOf: teamOf };

export const SEATS: readonly Seat[] = seatsOf(T42_SEAT_RING);

export function partnerOf(seat: Seat): Seat {
  return seatAt(T42_SEAT_RING, seat + 2);
}

/** The next seat to the left, passing over `sittingOut` (the partner who sits out a Nello hand). */
export function seatAfter(seat: Seat, sittingOut: readonly Seat[] = []): Seat {
  return nextSeat(T42_SEAT_RING, seat, sittingOut);
}
