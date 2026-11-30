// The games the engine plays, by id. Rooms, the protocol and saves name a game and reach its rules only through here,
// so Tennessee 51 and Texas Moon join by adding an entry (docs/PLAN-TN51-MOON.md). A game's state says which game it
// is (`state.game`), so a saved or sent state always finds its own rules.

import type { Seed } from "./rng.ts";
import type { Seat, SeatRing } from "./seats.ts";
import { apply, applyHost, newGame } from "./t42/game.ts";
import { findMove } from "./t42/moves.ts";
import type { Options } from "./t42/options.ts";
import { parseOptions } from "./t42/options.ts";
import type { Action, Applied, ApplyResult, GameEvent, GameState, HostAction } from "./t42/state.ts";
import type { Ruleset } from "./t42/ruleset.ts";
import { T42 } from "./t42/ruleset.ts";
import { TN51 } from "./tn51/ruleset.ts";
import type { SeatView } from "./t42/view.ts";
import { view } from "./t42/view.ts";
import type { Tile } from "./tiles.ts";

export const GAME_IDS = ["t42", "tn51"] as const;
export type GameId = (typeof GAME_IDS)[number];

// What every game's rules are made of. The partnership game's types (Texas 42, Tennessee 51) stand for all games while
// they are the only ones; each will be the union of the games' own types as Texas Moon is added.
export type { Action, Applied, ApplyResult, GameEvent, GameState, HostAction, Options, SeatView };
export type { ErrorCode } from "./t42/state.ts";

/** One game's rules, as the host, protocol and saves use them. */
export interface Game {
  /** Its seat ring: how many sit at the table, and who scores together. */
  readonly seatRing: SeatRing;
  /** The set it is played with, every tile of it on the table all game. */
  readonly tiles: readonly Tile[];
  /** Tiles in each hand, and so tricks in a hand. */
  readonly handSize: number;
  /** The game's options from untrusted input: missing ones take their default, a bad one is refused with why. */
  readonly parseOptions: (input: unknown) => Options | string;
  /** A new game dealt from `seed` (the host's; a bad seed is a host bug and throws). */
  readonly newGame: (options: Options, seed: Seed) => Applied;
  /** One player's move, straight from a client: applied only when it is one of the seat's legal moves. */
  readonly apply: (state: GameState, seat: Seat, action: unknown) => ApplyResult;
  /** A move the table makes, such as dealing the next hand. */
  readonly applyHost: (state: GameState, action: HostAction) => ApplyResult;
  /** What `seat` may see and do. */
  readonly view: (state: GameState, seat: Seat) => SeatView;
  /** The legal move a sent action asks for, as the engine lists it, or null. */
  readonly findMove: (state: GameState, seat: Seat, action: unknown) => Action | null;
}

/** A partnership game: the shared state machine, dealt by the game's ruleset; after the deal a state names its own. */
function partnershipGame(rules: Ruleset): Game {
  const deal = (options: Options, seed: Seed): Applied => newGame(rules, options, seed);
  return {
    seatRing: rules.seatRing,
    tiles: rules.tiles,
    handSize: rules.handSize,
    parseOptions,
    newGame: deal,
    apply,
    applyHost,
    view,
    findMove,
  };
}

export const GAMES: { readonly [Id in GameId]: Game } = {
  t42: partnershipGame(T42),
  tn51: partnershipGame(TN51),
};

export function isGameId(value: unknown): value is GameId {
  return typeof value === "string" && (GAME_IDS as readonly string[]).includes(value);
}

/** The rules a state is played by. */
export function rulesOf(state: GameState): Game {
  return GAMES[state.game];
}
