// Texas 42's bidding chances corrected against real play (ai/chances.ts): double-dummy chances are optimistic, so
// `node tools/calibrate-bidding.ts` plays seeded games with the search play and fits, per kind of bid, the
// logistic correction that makes predicted chances match the contracts made (9856 contracts). Written by
// the tool, never by hand.

import type { ChanceModel } from "../chances.ts";

export const T42_CHANCE_CALIBRATION: ChanceModel["calibration"] = {
  points: { scale: 0.648, shift: -0.73, partnerBid: 0.228, partnerPassed: -0.056, perLevel: -0.053 },
  allTricks: { scale: 0.597, shift: -1.516, partnerBid: 0.45, partnerPassed: 0.154, perLevel: 0 },
  nello: { scale: 0.581, shift: 0.328, partnerBid: 0.056, partnerPassed: -0.06, perLevel: 0 },
};
