// Texas 42's chance model (ai/chances.ts): its fitted curves and their correction against real play, as the bidding bot
// (bot.ts) and the searching bot's deal weights (search-play.ts) use it.

import type { ChanceModel } from "../chances.ts";
import { T42_CHANCE_CALIBRATION } from "./chance-calibration.ts";
import { T42_CHANCE_CURVES } from "./chance-curves.ts";

export const T42_CHANCES: ChanceModel = { curves: T42_CHANCE_CURVES, calibration: T42_CHANCE_CALIBRATION };
