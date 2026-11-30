// Tennessee 51's bidding weights, fitted by `node tools/calibrate-bots.ts tn51 4000`: 4000 seeded deals of the
// double-seven set to six seats, and for every seat every contract it could name (eight pips, doubles, no trump)
// played out by the bots, then a least-squares fit of its team's points against the hand's shape. Nello was played
// with each of the three opponents sitting out in turn (72000 hands) and fitted below exposure 16. Run it again after
// changing how bots play.

import type { BiddingModel } from "../bidding.ts";

export const TN51_BIDDING: BiddingModel = {
  points: {
    pip: {
      base: 15.91,
      weights: {
        trumps: 4.6,
        topTrumps: 2.53,
        sideDoubles: 2.61,
        coveredOffs: 0.47,
        looseCount: -0.33,
        voids: 0.21,
        count: 0.22,
      },
      spread: 11.82,
    },
    doubles: {
      base: 15.38,
      weights: {
        trumps: 5.57,
        topTrumps: 2.01,
        sideDoubles: 0,
        coveredOffs: 0,
        looseCount: -0.34,
        voids: -0.49,
        count: 0.37,
      },
      spread: 11.85,
    },
    noTrump: {
      base: 20.06,
      weights: {
        trumps: 0,
        topTrumps: 0,
        sideDoubles: 4.81,
        coveredOffs: 1.7,
        looseCount: -0.58,
        voids: -0.09,
        count: 0.24,
      },
      spread: 11.58,
    },
  },
  nello: { centre: 2.11, slope: 1.711 },
};
