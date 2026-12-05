// Texas 42's bidding chances corrected against real play (ai/chances.ts): double-dummy chances are optimistic, so
// `node tools/calibrate-bidding.ts` plays seeded games with the search play and fits, per kind of bid, the
// logistic correction that makes predicted chances match the contracts made (16366 contracts). Written by
// the tool, never by hand.

import type { ChanceModel } from "../chances.ts";

export const T42_CHANCE_CALIBRATION: ChanceModel["calibration"] = {
  points: { scale: 0.734, shift: -0.627, partnerBid: 0.227, partnerPassed: -0.092, perLevel: -0.202 },
  allTricks: { scale: 0.597, shift: -1.516, partnerBid: 0.45, partnerPassed: 0.154, perLevel: 0 },
  nello: { scale: 0.739, shift: 0.312, partnerBid: 0.034, partnerPassed: 0.084, perLevel: 0 },
};
