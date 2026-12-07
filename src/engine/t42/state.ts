// The shape of a partnership game (Texas 42, Tennessee 51): its state (plain JSON, so it can be saved, sent and replayed), the actions players
// take, the events an action produces, and the result of applying one.

import type { LayDownClaim } from "../core/laydown.ts";
import type { Seed } from "../rng.ts";
import type { PerSeat, PerTeam, Seat, Team } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import type { Contract, Play } from "../core/contract.ts";
import type { ErrorCode, Refusal } from "../core/moves.ts";
import type { Trick } from "../core/trick.ts";
import type { Bid } from "./bidding.ts";
import type { Options } from "./options.ts";
import type { PartnershipGameId } from "./ruleset.ts";

/** handOver: the hand ended or was thrown in, and the host deals the next one. */
export type Phase = "bidding" | "contract" | "play" | "handOver" | "gameOver";

export interface BidEntry {
  readonly seat: Seat;
  /** null: the seat passed. */
  readonly bid: Bid | null;
}

export type HandOutcome = "made" | "set" | "nelloMade" | "nelloCaught";

export interface HandResult {
  readonly bidder: Seat;
  readonly bid: Bid;
  readonly contract: Contract;
  readonly outcome: HandOutcome;
  /** The team that scored the hand's marks. */
  readonly team: Team;
  readonly marks: number;
  readonly points: PerTeam<number>;
  /** The seat that laid its hand down to end the hand (R-068), or null. */
  readonly laidDown: Seat | null;
  /** What a lay-down rested on: the tiles that make it certain, and for sure tricks their points (John). */
  readonly claim?: LayDownClaim;
  /** Every seat's unplayed tiles when the hand ended. */
  readonly unplayed: PerSeat<readonly Tile[]>;
}

export interface GameState {
  /** Which game this is, so a saved or sent state finds its rules (engine/games.ts). */
  readonly game: PartnershipGameId;
  readonly options: Options;
  readonly phase: Phase;
  readonly marks: PerTeam<number>;
  /** Hands dealt so far this game, including thrown-in ones. */
  readonly handNo: number;
  readonly dealer: Seat;
  /** Whose move it is; in handOver and gameOver, nobody's (the last mover). */
  readonly turn: Seat;
  readonly hands: PerSeat<readonly Tile[]>;
  readonly bids: readonly BidEntry[];
  /** The winning bid so far, and who made it. */
  readonly high: BidEntry | null;
  readonly contract: Contract | null;
  /**
   * The seats out of a Nello hand, lowest first: the bidder's team-mates, and the opponent the bidder chose where the
   * game has one sit out (Tennessee 51). Empty in any other hand.
   */
  readonly sittingOut: readonly Seat[];
  readonly trick: readonly Play[];
  readonly tricks: readonly Trick[];
  readonly points: PerTeam<number>;
  /** The bidder may now call for the trump double (first trick, pip trump). */
  readonly callPending: boolean;
  /** The trump double was called for: whoever holds it must play it on this trick. */
  readonly doubleCalled: boolean;
  /** The last hand's result; null while a hand is played, or when it was thrown in. */
  readonly result: HandResult | null;
  readonly winner: Team | null;
}

export type Action =
  | { readonly type: "bid"; readonly bid: Bid }
  | { readonly type: "pass" }
  /** `opponentOut`: in a Nello where the bidder picks an opponent to sit out (Tennessee 51), that opponent. */
  | { readonly type: "contract"; readonly contract: Contract; readonly opponentOut?: Seat }
  | { readonly type: "callDouble"; readonly call: boolean }
  | { readonly type: "play"; readonly tile: Tile }
  | { readonly type: "layDown"; readonly claim?: LayDownClaim };

/**
 * Moves the table makes, not a player: the room host sends them when it is time. Each deal has its own seed, drawn by
 * the host from a crypto RNG, so no deal tells anyone about the next.
 */
export type HostAction = { readonly type: "nextHand"; readonly seed: Seed };

/** What happened, in order. Events carry no hidden information: a hand appears only once it is shown to everyone. */
export type GameEvent =
  | { readonly type: "dealt"; readonly handNo: number; readonly dealer: Seat }
  | { readonly type: "bid"; readonly seat: Seat; readonly bid: Bid }
  | { readonly type: "passed"; readonly seat: Seat }
  | { readonly type: "thrownIn" }
  | {
      readonly type: "contractSet";
      readonly seat: Seat;
      readonly contract: Contract;
      readonly sittingOut: readonly Seat[];
    }
  | { readonly type: "doubleCall"; readonly seat: Seat; readonly call: boolean }
  | { readonly type: "played"; readonly seat: Seat; readonly tile: Tile }
  | { readonly type: "trickWon"; readonly seat: Seat; readonly points: number }
  | { readonly type: "laidDown"; readonly seat: Seat; readonly hand: readonly Tile[]; readonly claim?: LayDownClaim }
  | { readonly type: "handEnded"; readonly result: HandResult }
  | { readonly type: "gameEnded"; readonly winner: Team; readonly marks: PerTeam<number> };

export type { ErrorCode } from "../core/moves.ts";

export interface Applied {
  readonly ok: true;
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

export type ApplyResult = Applied | Refusal;

/** What a new deal clears, in the state and in a client following it: no bids, contract, tricks or points yet. */
export const NEW_HAND: Pick<
  GameState,
  | "bids"
  | "high"
  | "contract"
  | "sittingOut"
  | "trick"
  | "tricks"
  | "points"
  | "callPending"
  | "doubleCalled"
  | "result"
> = {
  bids: [],
  high: null,
  contract: null,
  sittingOut: [],
  trick: [],
  tricks: [],
  points: [0, 0],
  callPending: false,
  doubleCalled: false,
  result: null,
};

export function ok(state: GameState, events: readonly GameEvent[]): Applied {
  return { ok: true, state, events };
}

export function fail(code: ErrorCode, message: string): ApplyResult {
  return { ok: false, code, message };
}
