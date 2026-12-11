// The shape of a Texas Moon game (docs/RULES-MOON.md): three players each for themselves, 7 tiles each from the
// 22-tile set and one left over, the widow. Its state (plain JSON, so it can be saved, sent and replayed), the actions
// players take, the events an action produces, and the result of applying one.

import type { LayDownClaim } from "../core/laydown.ts";
import type { Seed } from "../rng.ts";
import type { PerSeat, Seat, SeatRing } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import type { Contract, Play } from "../core/contract.ts";
import type { ErrorCode, Refusal } from "../core/moves.ts";
import type { Trick } from "../core/trick.ts";
import type { Options } from "../t42/options.ts";
import type { GameEvent as PartnershipEvent } from "../t42/state.ts";

/** Three seats, each its own side: everyone plays for themselves. */
export const MOON_SEAT_RING: SeatRing = { seats: 3, sideOf: (seat) => seat };

/** Tiles in each hand, and so tricks in every hand: all 7 are always played. */
export const MOON_HAND_SIZE = 7;

/** The lowest bid, in tricks. */
export const MIN_TRICKS = 4;

/** The game ends after the first hand that leaves someone with this many points or more. */
export const GAME_POINTS = 21;

/**
 * widow: the bid winner has seen the widow and may swap one tile for it. contract: they name trump. handOver: the hand
 * ended or was thrown in, and the host deals the next one.
 */
export type MoonPhase = "bidding" | "widow" | "contract" | "play" | "handOver" | "gameOver";

/** A bid of a number of tricks, 4 to 7; a shoot is a bid of all 7 played for 21 points, and beats a plain 7. */
export interface MoonBid {
  readonly tricks: number;
  readonly shoot: boolean;
}

export interface MoonBidEntry {
  readonly seat: Seat;
  /** null: the seat passed. */
  readonly bid: MoonBid | null;
}

export interface MoonHandResult {
  readonly bidder: Seat;
  readonly bid: MoonBid;
  readonly contract: Contract;
  /** The bidder took at least the tricks bid (all 7 in a shoot). */
  readonly made: boolean;
  /** Tricks each seat took. */
  readonly tricks: PerSeat<number>;
  /** What each seat scored for the hand (a failed shoot is -21 to the bidder). */
  readonly scored: PerSeat<number>;
  /** The seat that laid its hand down to end the hand (R-068), or null. */
  readonly laidDown: Seat | null;
  /** Why that lay-down was certain: every trick left, and the tiles it rested on. */
  readonly claim?: LayDownClaim;
  /** Every seat's unplayed tiles when the hand ended. */
  readonly unplayed: PerSeat<readonly Tile[]>;
}

export interface MoonState {
  /** Which game this is, so a saved or sent state finds its rules (engine/games.ts). */
  readonly game: "moon";
  /** The table options; Texas Moon plays by Call for the Double and Doubles Follow Me (RULES-MOON.md 7). */
  readonly options: Options;
  readonly phase: MoonPhase;
  /** Each seat's game points; a failed shoot can take them below zero. */
  readonly scores: PerSeat<number>;
  /** Hands dealt so far this game, including thrown-in ones. */
  readonly handNo: number;
  readonly dealer: Seat;
  /** Whose move it is; in handOver and gameOver, nobody's (the last mover). */
  readonly turn: Seat;
  readonly hands: PerSeat<readonly Tile[]>;
  /** The tile in the widow spot: the undealt tile, then whichever the bid winner left there. Hidden until shown. */
  readonly widow: Tile;
  /** The widow spot is face up to everyone: the bid winner has swapped or kept, and its tile is out of play. */
  readonly widowShown: boolean;
  readonly bids: readonly MoonBidEntry[];
  /** The winning bid so far, and who made it. */
  readonly high: MoonBidEntry | null;
  readonly contract: Contract | null;
  readonly trick: readonly Play[];
  readonly tricks: readonly Trick[];
  /** The bidder may now call for the trump double (first trick, pip trump). */
  readonly callPending: boolean;
  /** The trump double was called for: whoever holds it must play it on this trick. */
  readonly doubleCalled: boolean;
  /** The last hand's result; null while a hand is played, or when it was thrown in. */
  readonly result: MoonHandResult | null;
  readonly winner: Seat | null;
}

export type MoonAction =
  | { readonly type: "bid"; readonly bid: MoonBid }
  | { readonly type: "pass" }
  /** The bid winner trades `tile` from their hand for the widow. */
  | { readonly type: "swap"; readonly tile: Tile }
  /** The bid winner keeps their hand and leaves the widow where it is. */
  | { readonly type: "keep" }
  | { readonly type: "contract"; readonly contract: Contract }
  | { readonly type: "callDouble"; readonly call: boolean }
  | { readonly type: "play"; readonly tile: Tile }
  | { readonly type: "layDown"; readonly claim?: LayDownClaim };

/** Moves the table makes: the host deals the next hand from a fresh seed, as in the partnership games. */
export type MoonHostAction = { readonly type: "nextHand"; readonly seed: Seed };

/**
 * What happened, in order. Events carry no hidden information: the widow appears only once it is face up, and a hand
 * only once it is shown to everyone. Events every game shares keep the partnership games' shape.
 */
export type MoonEvent =
  | Extract<PartnershipEvent, { readonly type: "dealt" | "passed" | "thrownIn" | "doubleCall" | "played" }>
  | Extract<PartnershipEvent, { readonly type: "trickWon" | "laidDown" }>
  | { readonly type: "bid"; readonly seat: Seat; readonly bid: MoonBid }
  /** The widow spot turned face up: `swapped` when the bidder traded a tile for it, `shown` the tile now there. */
  | { readonly type: "widowShown"; readonly seat: Seat; readonly swapped: boolean; readonly shown: Tile }
  | { readonly type: "contractSet"; readonly seat: Seat; readonly contract: Contract }
  | { readonly type: "handEnded"; readonly result: MoonHandResult }
  | { readonly type: "gameEnded"; readonly winner: Seat; readonly scores: PerSeat<number> };

export interface MoonApplied {
  readonly ok: true;
  readonly state: MoonState;
  readonly events: readonly MoonEvent[];
}

export type MoonApplyResult = MoonApplied | Refusal;

/** What a new deal clears: no bids, contract, tricks or result yet, and the widow face down. */
export const NEW_MOON_HAND: Pick<
  MoonState,
  "widowShown" | "bids" | "high" | "contract" | "trick" | "tricks" | "callPending" | "doubleCalled" | "result"
> = {
  widowShown: false,
  bids: [],
  high: null,
  contract: null,
  trick: [],
  tricks: [],
  callPending: false,
  doubleCalled: false,
  result: null,
};

export function ok(state: MoonState, events: readonly MoonEvent[]): MoonApplied {
  return { ok: true, state, events };
}

export function fail(code: ErrorCode, message: string): MoonApplyResult {
  return { ok: false, code, message };
}
