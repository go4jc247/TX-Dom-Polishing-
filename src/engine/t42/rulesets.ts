// The ruleset of each partnership game, found by the game a state names, so a saved or sent state plays by its own
// numbers wherever it goes.

import type { PartnershipGameId, Ruleset } from "./ruleset.ts";
import { T42 } from "./ruleset.ts";

const RULESETS: { readonly [Id in PartnershipGameId]: Ruleset } = { t42: T42 };

export function rulesetOf(game: PartnershipGameId): Ruleset {
  return RULESETS[game];
}
