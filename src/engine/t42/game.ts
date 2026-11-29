// The Texas 42 rules engine: start a game, then apply one move at a time. `apply` is pure: it never changes the state
// it is given, uses no clock and no Math.random (every deal comes from a seed the host supplies), and refuses any
// illegal move with a reason, so the same seeds and moves always give the same game.

import type { RngState, Seed } from "../rng.ts";
import { isSeed, next, seedRng, shuffle } from "../rng.ts";
import type { PerSeat, Seat } from "../seats.ts";
import { nextSeat, partnerOf, seatAt } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { DOUBLE_SIX } from "../tiles.ts";
import type { Bid } from "./bidding.ts";
import type { Contract } from "./contract.ts";
import { findMove, openContracts } from "./moves.ts";
import type { Options } from "./options.ts";
import { callDouble, layDown, playTile, TRICKS_PER_HAND } from "./play.ts";
import type { Action, Applied, ApplyResult, GameEvent, GameState, HostAction, Phase } from "./state.ts";
import { fail, ok } from "./state.ts";

/** Highest tile first. Tiles are two digits, so comparing the text compares the tiles. */
function byHighFirst(a: Tile, b: Tile): number {
  if (a === b) return 0;
  return a > b ? -1 : 1;
}

function dealHands(rng: RngState): PerSeat<readonly Tile[]> {
  const [deck] = shuffle(DOUBLE_SIX, rng);
  const hand = (seat: number): Tile[] =>
    deck.slice(seat * TRICKS_PER_HAND, (seat + 1) * TRICKS_PER_HAND).sort(byHighFirst);
  return [hand(0), hand(1), hand(2), hand(3)];
}

/** A fresh hand dealt by `dealer`; the seat to the dealer's left bids first and the dealer bids last. */
function deal(state: GameState, dealer: Seat, rng: RngState): Applied {
  const hands = dealHands(rng);
  const handNo = state.handNo + 1;
  const dealt: GameState = {
    ...state,
    phase: "bidding",
    handNo,
    dealer,
    turn: nextSeat(dealer),
    hands,
    bids: [],
    high: null,
    contract: null,
    sittingOut: null,
    trick: [],
    tricks: [],
    points: [0, 0],
    callPending: false,
    doubleCalled: false,
    result: null,
  };
  return ok(dealt, [{ type: "dealt", handNo, dealer }]);
}

/** A new game: the first dealer is drawn from the seed, which then deals the first hand. */
export function newGame(options: Options, seed: Seed): Applied {
  // Only the host calls this, so a bad seed is a host bug: fail loudly rather than deal from a shrunken seed.
  if (!isSeed(seed)) throw new RangeError("A game needs four 32-bit seed words");
  const [draw, rng] = next(seedRng(seed));
  const empty: PerSeat<readonly Tile[]> = [[], [], [], []];
  const blank: GameState = {
    options,
    phase: "bidding",
    marks: [0, 0],
    handNo: 0,
    dealer: 0,
    turn: 0,
    hands: empty,
    bids: [],
    high: null,
    contract: null,
    sittingOut: null,
    trick: [],
    tricks: [],
    points: [0, 0],
    callPending: false,
    doubleCalled: false,
    result: null,
    winner: null,
  };
  return deal(blank, seatAt(draw), rng);
}

function startPlay(state: GameState, bidder: Seat, contract: Contract, events: GameEvent[]): Applied {
  const after: GameState = {
    ...state,
    phase: "play",
    contract,
    sittingOut: contract.kind === "nello" ? partnerOf(bidder) : null,
    turn: bidder,
  };
  return ok(after, [...events, { type: "contractSet", seat: bidder, contract }]);
}

/** After the last bid: throw the hand in if everyone passed (the host deals the next), else the winner names the contract. */
function endAuction(state: GameState, events: GameEvent[]): Applied {
  const high = state.high;
  if (high === null || high.bid === null) return ok({ ...state, phase: "handOver" }, [...events, { type: "thrownIn" }]);
  const choices = openContracts(state);
  const [only] = choices;
  if (choices.length === 1 && only !== undefined) return startPlay(state, high.seat, only, events);
  return ok({ ...state, phase: "contract", turn: high.seat }, events);
}

// The moves below come from `findMove`, so they are already known to be legal.

function bidOrPass(state: GameState, seat: Seat, bid: Bid | null): ApplyResult {
  const entry = { seat, bid };
  const bids = [...state.bids, entry];
  const high = bid === null ? state.high : entry;
  const event: GameEvent = bid === null ? { type: "passed", seat } : { type: "bid", seat, bid };
  if (bids.length < 4) return ok({ ...state, bids, high, turn: nextSeat(seat) }, [event]);
  return endAuction({ ...state, bids, high }, [event]);
}

const PHASE_OF: { readonly [K in Action["type"]]: Phase } = {
  bid: "bidding",
  pass: "bidding",
  contract: "contract",
  callDouble: "play",
  play: "play",
  layDown: "play",
};

function dispatch(state: GameState, seat: Seat, action: Action): ApplyResult {
  switch (action.type) {
    case "bid":
      return bidOrPass(state, seat, action.bid);
    case "pass":
      return bidOrPass(state, seat, null);
    case "contract":
      return startPlay(state, seat, action.contract, []);
    case "callDouble":
      return callDouble(state, seat, action.call);
    case "play":
      return playTile(state, seat, action.tile);
    case "layDown":
      return layDown(state, seat);
  }
}

function isActionType(type: unknown): type is Action["type"] {
  return typeof type === "string" && Object.hasOwn(PHASE_OF, type);
}

/** The move's type when it names one; a client can send anything, so this refuses rather than throws on junk. */
function typeOf(action: unknown): Action["type"] | null {
  if (typeof action !== "object" || action === null || !("type" in action)) return null;
  return isActionType(action.type) ? action.type : null;
}

/**
 * One player's move, straight from a client. It is accepted only when it is one of the moves `legalActions` lists
 * for that seat, and the listed copy is what gets applied and stored.
 */
export function apply(state: GameState, seat: Seat, action: unknown): ApplyResult {
  const type = typeOf(action);
  if (type === null) return fail("illegal", "That isn't a move");
  if (state.phase !== PHASE_OF[type]) return fail("wrongPhase", `Can't ${type} during ${state.phase}`);
  if (seat !== state.turn) return fail("notYourTurn", "It isn't your turn");
  const move = findMove(state, seat, action);
  if (move === null) return fail("illegal", "That move isn't allowed now");
  return dispatch(state, seat, move);
}

/** A move the table makes: deal the next hand from a fresh seed once the room has shown how the last one ended. */
export function applyHost(state: GameState, action: HostAction): ApplyResult {
  if (action.type !== "nextHand" || state.phase !== "handOver") return fail("wrongPhase", "No hand to deal now");
  if (!isSeed(action.seed)) return fail("illegal", "A deal needs four 32-bit seed words");
  return deal(state, nextSeat(state.dealer), seedRng(action.seed));
}
