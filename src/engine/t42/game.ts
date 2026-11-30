// The partnership games' rules engine (Texas 42, Tennessee 51): start a game by its ruleset, then apply one move at a
// time. `apply` is pure: it never changes the state it is given, uses no clock and no Math.random (every deal comes
// from a seed the host supplies), and refuses any illegal move with a reason, so the same seeds and moves always give
// the same game.

import type { RngState, Seed } from "../rng.ts";
import { isSeed, next, seedRng, shuffle } from "../rng.ts";
import type { PerSeat, Seat } from "../seats.ts";
import { nextSeat, seatAt, seatsOf } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { byHighFirst } from "../tiles.ts";
import type { Bid } from "./bidding.ts";
import type { ContractMove } from "./moves.ts";
import { contractMoves, findMove } from "./moves.ts";
import type { Options } from "./options.ts";
import { callDouble, layDown, playTile } from "./play.ts";
import type { Ruleset } from "./ruleset.ts";
import { teamMatesOf } from "./ruleset.ts";
import { rulesetOf } from "./rulesets.ts";
import type { Action, Applied, ApplyResult, GameEvent, GameState, HostAction, Phase } from "./state.ts";
import { fail, NEW_HAND, ok } from "./state.ts";

/** The whole set shuffled and dealt, an equal hand to each seat. */
function dealHands(rules: Ruleset, rng: RngState): PerSeat<readonly Tile[]> {
  const [deck] = shuffle(rules.tiles, rng);
  const { handSize } = rules;
  return seatsOf(rules.seatRing).map((seat) => deck.slice(seat * handSize, (seat + 1) * handSize).sort(byHighFirst));
}

/** A fresh hand dealt by `dealer`; the seat to the dealer's left bids first and the dealer bids last. */
function deal(state: GameState, dealer: Seat, rng: RngState): Applied {
  const rules = rulesetOf(state.game);
  const hands = dealHands(rules, rng);
  const handNo = state.handNo + 1;
  const dealt: GameState = {
    ...state,
    phase: "bidding",
    handNo,
    dealer,
    turn: nextSeat(rules.seatRing, dealer),
    hands,
    ...NEW_HAND,
  };
  return ok(dealt, [{ type: "dealt", handNo, dealer }]);
}

/** A new game of `rules`: the first dealer is drawn from the seed, which then deals the first hand. */
export function newGame(rules: Ruleset, options: Options, seed: Seed): Applied {
  // Only the host calls this, so a bad seed is a host bug: fail loudly rather than deal from a shrunken seed.
  if (!isSeed(seed)) throw new RangeError("A game needs four 32-bit seed words");
  const [draw, rng] = next(seedRng(seed));
  const blank: GameState = {
    game: rules.game,
    options,
    phase: "bidding",
    marks: [0, 0],
    handNo: 0,
    dealer: 0,
    turn: 0,
    hands: seatsOf(rules.seatRing).map(() => []),
    ...NEW_HAND,
    winner: null,
  };
  return deal(blank, seatAt(rules.seatRing, draw), rng);
}

/** Who sits out the hand `bidder` plays as `contract`: in Nello their team-mates, and the opponent they chose. */
function sitOuts(state: GameState, bidder: Seat, move: ContractMove): Seat[] {
  if (move.contract.kind !== "nello") return [];
  const out = teamMatesOf(rulesetOf(state.game), bidder);
  if (move.opponentOut !== undefined) out.push(move.opponentOut);
  return out.sort((a, b) => a - b);
}

function startPlay(state: GameState, bidder: Seat, move: ContractMove, events: GameEvent[]): Applied {
  const { contract } = move;
  const sittingOut = sitOuts(state, bidder, move);
  const after: GameState = { ...state, phase: "play", contract, sittingOut, turn: bidder };
  return ok(after, [...events, { type: "contractSet", seat: bidder, contract, sittingOut }]);
}

/** After the last bid: throw the hand in if everyone passed (the host deals the next), else the winner names the contract. */
function endAuction(state: GameState, events: GameEvent[]): Applied {
  const high = state.high;
  if (high === null || high.bid === null) return ok({ ...state, phase: "handOver" }, [...events, { type: "thrownIn" }]);
  const choices = contractMoves(state);
  const [only] = choices;
  if (choices.length === 1 && only !== undefined) return startPlay(state, high.seat, only, events);
  return ok({ ...state, phase: "contract", turn: high.seat }, events);
}

// The moves below come from `findMove`, so they are already known to be legal.

function bidOrPass(state: GameState, seat: Seat, bid: Bid | null): ApplyResult {
  const { seatRing } = rulesetOf(state.game);
  const entry = { seat, bid };
  const bids = [...state.bids, entry];
  const high = bid === null ? state.high : entry;
  const event: GameEvent = bid === null ? { type: "passed", seat } : { type: "bid", seat, bid };
  if (bids.length < seatRing.seats) return ok({ ...state, bids, high, turn: nextSeat(seatRing, seat) }, [event]);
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
      return startPlay(state, seat, action, []);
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
  return deal(state, nextSeat(rulesetOf(state.game).seatRing, state.dealer), seedRng(action.seed));
}
