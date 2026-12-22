// The real Texas 42 for John's 3D table page (assets/table-3d/): the build bundles this as the page's global TX42, so
// the scene plays the engine's game with the engine's bots instead of its own stand-in rules.

import { chooseAction } from "../engine/ai/bot.ts";
import { CHARACTERS, DEFAULT_CHARACTER, TIERS } from "../engine/ai/characters.ts";
import { GAMES, type Action, type ApplyResult, type GameState, type SeatView } from "../engine/games.ts";
import type { Seed } from "../engine/rng.ts";
import type { Seat } from "../engine/seats.ts";

const T42 = GAMES.t42;

/**
 * A new game of Texas 42 dealt from `seed`, played by the house rules in `rules` (the same rules object the Texas 42
 * game keeps). Rules left out, or rules that aren't valid, take the defaults.
 */
export function newGame(seed: Seed, rules?: unknown): GameState {
  const chosen = T42.parseOptions(rules ?? {});
  const options = typeof chosen === "string" ? T42.parseOptions({}) : chosen;
  if (typeof options === "string") throw new Error(options);
  return T42.newGame(options, seed).state;
}

/** One seat's move. */
export function apply(state: GameState, seat: Seat, action: unknown): ApplyResult {
  return T42.apply(state, seat, action);
}

/** The next hand, dealt from `seed`. */
export function nextHand(state: GameState, seed: Seed): ApplyResult {
  return T42.applyHost(state, { type: "nextHand", seed });
}

/** What `seat` sees and may do. */
export function view(state: GameState, seat: Seat): SeatView {
  return T42.view(state, seat);
}

/** The bot's move for `seat`, played as `character`. */
export function botMove(state: GameState, seat: Seat, character: string): Action | null {
  return chooseAction(T42.view(state, seat), character);
}

/** The Hint: the move the full bot would make for `seat` now. */
export function hint(state: GameState, seat: Seat): Action | null {
  return chooseAction(T42.view(state, seat), DEFAULT_CHARACTER);
}

/** The characters to pick from, with their tier names. */
export function characters(): { id: string; name: string; tier: string }[] {
  return CHARACTERS.map((c) => ({ id: c.id, name: c.name, tier: TIERS[c.tier] ?? "" }));
}
