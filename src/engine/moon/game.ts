// Texas Moon's rules engine (docs/RULES-MOON.md, with the decisions in docs/PLAN-TN51-MOON.md): start a game, then
// apply one move at a time. Like the partnership games' engine it is pure: no clock, no Math.random (every deal comes
// from a seed the host supplies), and an illegal move is refused with a reason, so the same seeds and moves always
// give the same game.

import type { RngState, Seed } from "../rng.ts";
import { isSeed, next, seedRng, shuffle } from "../rng.ts";
import type { Seat } from "../seats.ts";
import { nextSeat, seatAt, seatsOf } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { byHighFirst, MOON_SET } from "../tiles.ts";
import { checkMove } from "../core/moves.ts";
import type { Options } from "../t42/options.ts";
import { findMoonMove } from "./moves.ts";
import { callDouble, layDown, playTile } from "./play.ts";
import type { MoonAction, MoonApplied, MoonApplyResult, MoonBid, MoonEvent, MoonHostAction } from "./state.ts";
import type { MoonPhase, MoonState } from "./state.ts";
import { fail, MOON_HAND_SIZE, MOON_SEAT_RING, NEW_MOON_HAND, ok } from "./state.ts";
import { settleWidow } from "./widow.ts";

/** A fresh hand dealt by `dealer`: 7 tiles to each seat and the last tile to the widow, face down. */
function deal(state: MoonState, dealer: Seat, rng: RngState): MoonApplied {
  const [deck] = shuffle(MOON_SET, rng);
  const hands = seatsOf(MOON_SEAT_RING).map((seat) =>
    deck.slice(seat * MOON_HAND_SIZE, (seat + 1) * MOON_HAND_SIZE).sort(byHighFirst),
  );
  const widow = deck[MOON_SEAT_RING.seats * MOON_HAND_SIZE];
  if (widow === undefined) throw new Error("the Moon set leaves no widow");
  const handNo = state.handNo + 1;
  // The seat to the dealer's left bids first and the dealer bids last (the decision taken in docs/PLAN-TN51-MOON.md).
  const turn = nextSeat(MOON_SEAT_RING, dealer);
  const dealt: MoonState = { ...state, phase: "bidding", handNo, dealer, turn, hands, widow, ...NEW_MOON_HAND };
  return ok(dealt, [{ type: "dealt", handNo, dealer }]);
}

/** A new game: the first dealer is drawn from the seed, which then deals the first hand. */
export function newMoonGame(options: Options, seed: Seed): MoonApplied {
  // Only the host calls this, so a bad seed is a host bug: fail loudly rather than deal from a shrunken seed.
  if (!isSeed(seed)) throw new RangeError("A game needs four 32-bit seed words");
  const [draw, rng] = next(seedRng(seed));
  // The blank table before the first deal, which deals the hands and the widow over these.
  const noTile: Tile = "00";
  const blank: MoonState = {
    game: "moon",
    options,
    phase: "bidding",
    scores: seatsOf(MOON_SEAT_RING).map(() => 0),
    handNo: 0,
    dealer: 0,
    turn: 0,
    hands: seatsOf(MOON_SEAT_RING).map(() => []),
    widow: noTile,
    ...NEW_MOON_HAND,
    winner: null,
  };
  return deal(blank, seatAt(MOON_SEAT_RING, draw), rng);
}

/**
 * After the last bid, or a shoot (nobody may bid or pass after one: John, 2026-12-11): throw the hand in if everyone
 * passed (the host deals the next), else the winner sees the widow.
 */
function endAuction(state: MoonState, events: MoonEvent[]): MoonApplied {
  const high = state.high;
  if (high === null) return ok({ ...state, phase: "handOver" }, [...events, { type: "thrownIn" }]);
  return ok({ ...state, phase: "widow", turn: high.seat }, events);
}

function bidOrPass(state: MoonState, seat: Seat, bid: MoonBid | null): MoonApplied {
  const entry = { seat, bid };
  const bids = [...state.bids, entry];
  const high = bid === null ? state.high : entry;
  const event: MoonEvent = bid === null ? { type: "passed", seat } : { type: "bid", seat, bid };
  if (bids.length < MOON_SEAT_RING.seats && bid?.shoot !== true)
    return ok({ ...state, bids, high, turn: nextSeat(MOON_SEAT_RING, seat) }, [event]);
  return endAuction({ ...state, bids, high }, [event]);
}

const PHASE_OF: { readonly [K in MoonAction["type"]]: MoonPhase } = {
  bid: "bidding",
  pass: "bidding",
  swap: "widow",
  keep: "widow",
  contract: "contract",
  callDouble: "play",
  play: "play",
  layDown: "play",
};

// The moves below come from `findMoonMove`, so they are already known to be legal.

function dispatch(state: MoonState, seat: Seat, action: MoonAction): MoonApplied {
  switch (action.type) {
    case "bid":
      return bidOrPass(state, seat, action.bid);
    case "pass":
      return bidOrPass(state, seat, null);
    case "swap":
      return settleWidow(state, seat, action.tile);
    case "keep":
      return settleWidow(state, seat, null);
    case "contract": {
      const { contract } = action;
      return ok({ ...state, phase: "play", contract, turn: seat }, [{ type: "contractSet", seat, contract }]);
    }
    case "callDouble":
      return callDouble(state, seat, action.call);
    case "play":
      return playTile(state, seat, action.tile);
    case "layDown":
      return layDown(state, seat);
  }
}

/** One player's move, straight from a client: accepted only when it is one of the moves listed for that seat. */
export function applyMoon(state: MoonState, seat: Seat, action: unknown): MoonApplyResult {
  const checked = checkMove(state, seat, action, PHASE_OF, (sent) => findMoonMove(state, seat, sent));
  return "move" in checked ? dispatch(state, seat, checked.move) : checked;
}

/** A move the table makes: deal the next hand, the deal passing to the left, once the last one's end has been shown. */
export function applyMoonHost(state: MoonState, action: MoonHostAction): MoonApplyResult {
  if (action.type !== "nextHand" || state.phase !== "handOver") return fail("wrongPhase", "No hand to deal now");
  if (!isSeed(action.seed)) return fail("illegal", "A deal needs four 32-bit seed words");
  return deal(state, nextSeat(MOON_SEAT_RING, state.dealer), seedRng(action.seed));
}
