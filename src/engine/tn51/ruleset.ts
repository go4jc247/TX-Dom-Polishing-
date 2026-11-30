// Tennessee 51 (docs/RULES-TN51.md): Texas 42 with six players in two teams of three, the double-seven set, six tiles
// and six tricks a hand, 51 points (6 tricks and 45 of count: 5-0, 4-1, 3-2, 7-3, 6-4 and 5-5), bids 34 to 51, and a
// Nello where the bidder's two team-mates and one opponent the bidder picks sit out. The partnership game in
// engine/t42 plays it by these numbers; its options are Texas 42's (RULES-TN51.md section 6).

import type { SeatRing } from "../seats.ts";
import { teamOf } from "../seats.ts";
import { DOUBLE_SEVEN, DOUBLE_SEVEN_PIPS } from "../tiles.ts";
import type { Ruleset } from "../t42/ruleset.ts";

/** Six seats; team-mates alternate round the table, so seats 0, 2 and 4 are one team and 1, 3 and 5 the other. */
export const TN51_SEAT_RING: SeatRing = { seats: 6, sideOf: teamOf };

export const TN51: Ruleset = {
  game: "tn51",
  seatRing: TN51_SEAT_RING,
  tiles: DOUBLE_SEVEN,
  pips: DOUBLE_SEVEN_PIPS,
  handSize: 6,
  minBid: 34,
  allPoints: 51,
  nelloOpponentSitsOut: true,
};
