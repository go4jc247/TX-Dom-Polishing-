// The games the engine plays, by id. Rooms, the protocol and saves name a game and reach its rules only through here
// (docs/PLAN-TN51-MOON.md). A game's state says which game it is (`state.game`), so a saved or sent state always finds
// its own rules.

import type { Seed } from "./rng.ts";
import type { Seat, SeatRing } from "./seats.ts";
import type { Tile } from "./tiles.ts";
import { MOON_SET } from "./tiles.ts";
import type { Refusal } from "./core/moves.ts";
import { apply, applyHost, newGame } from "./t42/game.ts";
import { findMove } from "./t42/moves.ts";
import type { Options } from "./t42/options.ts";
import { parseOptions } from "./t42/options.ts";
import type { Ruleset } from "./t42/ruleset.ts";
import { T42 } from "./t42/ruleset.ts";
import type * as Partnership from "./t42/state.ts";
import type { SeatView as PartnershipView } from "./t42/view.ts";
import { view } from "./t42/view.ts";
import { TN51 } from "./tn51/ruleset.ts";
import { applyMoon, applyMoonHost, newMoonGame } from "./moon/game.ts";
import { findMoonMove } from "./moon/moves.ts";
import type { MoonAction, MoonEvent, MoonState } from "./moon/state.ts";
import { MOON_HAND_SIZE, MOON_SEAT_RING } from "./moon/state.ts";
import type { MoonView } from "./moon/view.ts";
import { moonView } from "./moon/view.ts";

export const GAME_IDS = ["t42", "tn51", "moon"] as const;
export type GameId = (typeof GAME_IDS)[number];

/** Any game's state, move, event and view: the partnership games' (Texas 42, Tennessee 51) or Texas Moon's. */
export type GameState = Partnership.GameState | MoonState;
export type Action = Partnership.Action | MoonAction;
export type GameEvent = Partnership.GameEvent | MoonEvent;
export type SeatView = PartnershipView | MoonView;
/** Every game is played with the same table options; each reads those its rules have (RULES-MOON.md 7). */
export type { Options };
export type { HostAction } from "./t42/state.ts";
export type { ErrorCode } from "./core/moves.ts";

export interface Applied {
  readonly ok: true;
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

export type ApplyResult = Applied | Refusal;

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
  readonly applyHost: (state: GameState, action: Partnership.HostAction) => ApplyResult;
  /** What `seat` may see and do. */
  readonly view: (state: GameState, seat: Seat) => SeatView;
  /** The legal move a sent action asks for, as the engine lists it, or null. */
  readonly findMove: (state: GameState, seat: Seat, action: unknown) => Action | null;
}

/**
 * The state as the game it names. `GAMES[state.game]` is the only way a state reaches its game, so another game's
 * state here is a bug in the caller: it throws.
 */
function asPartnership(state: GameState): Partnership.GameState {
  if (state.game === "moon") throw new Error("a Texas Moon state was given to a partnership game");
  return state;
}

function asMoon(state: GameState): MoonState {
  if (state.game !== "moon") throw new Error(`a ${state.game} state was given to Texas Moon`);
  return state;
}

/** A partnership game: the shared state machine, dealt by the game's ruleset; after the deal a state names its own. */
function partnershipGame(rules: Ruleset): Game {
  return {
    seatRing: rules.seatRing,
    tiles: rules.tiles,
    handSize: rules.handSize,
    parseOptions,
    newGame: (options, seed) => newGame(rules, options, seed),
    apply: (state, seat, action) => apply(asPartnership(state), seat, action),
    applyHost: (state, action) => applyHost(asPartnership(state), action),
    view: (state, seat) => view(asPartnership(state), seat),
    findMove: (state, seat, action) => findMove(asPartnership(state), seat, action),
  };
}

/** Texas Moon: three players each for themselves, the 22-tile set, 7 tiles each and a widow. */
const MOON: Game = {
  seatRing: MOON_SEAT_RING,
  tiles: MOON_SET,
  handSize: MOON_HAND_SIZE,
  parseOptions,
  newGame: newMoonGame,
  apply: (state, seat, action) => applyMoon(asMoon(state), seat, action),
  applyHost: (state, action) => applyMoonHost(asMoon(state), action),
  view: (state, seat) => moonView(asMoon(state), seat),
  findMove: (state, seat, action) => findMoonMove(asMoon(state), seat, action),
};

export const GAMES: { readonly [Id in GameId]: Game } = {
  t42: partnershipGame(T42),
  tn51: partnershipGame(TN51),
  moon: MOON,
};

export function isGameId(value: unknown): value is GameId {
  return typeof value === "string" && (GAME_IDS as readonly string[]).includes(value);
}

/** The rules a state is played by. */
export function rulesOf(state: GameState): Game {
  return GAMES[state.game];
}
