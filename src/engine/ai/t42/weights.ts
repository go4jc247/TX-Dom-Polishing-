// Texas 42's bidding weights, fitted by `node tools/calibrate-bots.ts t42 4000` (4000 seeded deals, every seat and
// every contract it could name played out by the bots). Run it again after changing how bots play.

import type { BiddingModel } from "../bidding.ts";

export const T42_BIDDING: BiddingModel = {
  points: {
    pip: {
      base: 11.67,
      weights: {
        trumps: 3.46,
        topTrumps: 1.31,
        sideDoubles: 2.09,
        coveredOffs: 0.59,
        looseCount: -0.36,
        voids: 0.28,
        count: 0.3,
      },
      spread: 9.83,
    },
    doubles: {
      base: 12.77,
      weights: {
        trumps: 2.86,
        topTrumps: 0.74,
        sideDoubles: 0,
        coveredOffs: 0,
        looseCount: -0.49,
        voids: 0.56,
        count: 0.56,
      },
      spread: 9.11,
    },
    noTrump: {
      base: 14.62,
      weights: {
        trumps: 0,
        topTrumps: 0,
        sideDoubles: 2.95,
        coveredOffs: 1.31,
        looseCount: -0.63,
        voids: -0.11,
        count: 0.39,
      },
      spread: 10.22,
    },
  },
  nello: { centre: 1.91, slope: 2.236 },
};
