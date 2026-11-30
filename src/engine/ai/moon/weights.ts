// Texas Moon's bidding weights, fitted by `node tools/calibrate-bots.ts moon 4000`: 4000 seeded deals, and for every
// seat every contract worth fitting (a pip or doubles with three trumps or more, no trump with three doubles or more)
// played out by the bots with the dealt hand kept and the widow face up out of play: at a bid of 5 for the tricks
// (28355 hands, a least-squares fit; Moon has no count, so the count features are left out) and as a shoot for the
// chance of all seven (a logistic fit over the hands predicted at 5 tricks or more). Run it again after changing how
// bots play.

import type { MoonBiddingModel } from "./judge.ts";

export const MOON_BIDDING: MoonBiddingModel = {
  tricks: {
    pip: {
      base: -1.66,
      weights: {
        trumps: 1.41,
        topTrumps: 0.52,
        sideDoubles: 0.71,
        coveredOffs: 0.61,
        looseCount: 0,
        voids: -0.12,
        count: 0,
      },
      spread: 1.36,
    },
    doubles: {
      base: -0.43,
      weights: {
        trumps: 0.97,
        topTrumps: 0.55,
        sideDoubles: 0,
        coveredOffs: 0,
        looseCount: 0,
        voids: -0.02,
        count: 0,
      },
      spread: 1.16,
    },
    noTrump: {
      base: 0.11,
      weights: {
        trumps: 0,
        topTrumps: 0,
        sideDoubles: 0.94,
        coveredOffs: 0.63,
        looseCount: 0,
        voids: 0,
        count: 0,
      },
      spread: 1.09,
    },
  },
  allTricks: { centre: 5.99, slope: 1.761 },
};
