// The play of a Texas Moon hand and its scoring (docs/RULES-MOON.md sections 4 to 6). Tiles, trump, following and
// tricks are the shared rules in core/; every trick is worth 1 point, all 7 are always played (a lay-down gives the
// bidder the rest), and the hand is scored once the last trick is taken.

import type { PerSeat, Seat } from "../seats.ts";
import { atSeat, nextSeat, seatsOf } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { MOON_SET } from "../tiles.ts";
import type { Contract } from "../core/contract.ts";
import { isTrump, ledSuit, legalPlays } from "../core/contract.ts";
import type { LayDownClaim } from "../core/laydown.ts";
import { hiddenFrom, mayLayDown, sweepKeys } from "../core/laydown.ts";
import type { Trick } from "../core/trick.ts";
import { takenTrick, trickIsComplete, withPlay } from "../core/trick.ts";
import { offersCall } from "../t42/play.ts";
import type { MoonApplied, MoonBid, MoonEvent, MoonHandResult, MoonState } from "./state.ts";
import { GAME_POINTS, MOON_HAND_SIZE, MOON_SEAT_RING, ok } from "./state.ts";

/** What a shoot is worth: 21 to a bidder who takes every trick, -21 to one who doesn't. */
const SHOOT_POINTS = 21;

interface Bidding {
  readonly bidder: Seat;
  readonly bid: MoonBid;
  readonly contract: Contract;
}

/** The bidder, winning bid and contract of a hand in play (an error if called outside play). */
function bidding(state: MoonState): Bidding {
  const bid = state.high?.bid ?? null;
  if (state.high === null || bid === null || state.contract === null) throw new Error("no Moon hand is being played");
  return { bidder: state.high.seat, bid, contract: state.contract };
}

/** The tiles `seat` may play now (none when it isn't their turn to play a tile). */
export function playableTiles(state: MoonState, seat: Seat): Tile[] {
  if (state.phase !== "play" || seat !== state.turn || state.callPending) return [];
  const lead = state.trick[0]?.tile ?? null;
  return legalPlays(atSeat(state.hands, seat), lead, bidding(state).contract, { forceTrumpDouble: state.doubleCalled });
}

/**
 * Whether `seat` may lay down now (any seat, their turn or not, R-068) with a claim that is certain. The face-up widow
 * tile is out of play, so it is known to all, as the played tiles are.
 */
export function canLayDown(state: MoonState, seat: Seat): boolean {
  return mayLayDown(state, seat, MOON_SET, [state.widow]);
}

/**
 * Why `seat` may lay down now, or null if it may not: every trick left, and the tiles that rest on, said as the
 * partnership games say a sweep (so "Why?" can explain it, John 2026-12-11). The face-up widow tile is known to all.
 */
export function moonLayDownClaim(state: MoonState, seat: Seat): LayDownClaim | null {
  if (!canLayDown(state, seat) || state.contract === null) return null;
  const set = MOON_SET.filter((t) => t !== state.widow);
  const { keys, wins, answers } = sweepKeys(state, seat, set);
  const contract = state.contract;
  const trumpsOut = hiddenFrom(state, seat, set).filter((t) => isTrump(t, contract)).length;
  const lead = state.trick[0]?.tile;
  const led = lead === undefined ? {} : { led: ledSuit(lead, contract) };
  const told = { ...(wins === null ? {} : { wins, ...led }), ...(answers === undefined ? {} : { answers }) };
  return { kind: "sweep", keys, ...told, trumpsOut };
}

// The moves below come from the listed legal moves, so they are already known to be legal.

export function playTile(state: MoonState, seat: Seat, tile: Tile): MoonApplied {
  const { hands, trick } = withPlay(state.hands, state.trick, { seat, tile });
  const after: MoonState = { ...state, hands, trick };
  const events: MoonEvent[] = [{ type: "played", seat, tile }];
  if (trick.length === 1 && offersCall(state.options, bidding(state).contract, state.tricks.length, tile)) {
    return ok({ ...after, callPending: true }, events);
  }
  if (!trickIsComplete(trick, MOON_SEAT_RING.seats))
    return ok({ ...after, turn: nextSeat(MOON_SEAT_RING, seat) }, events);
  return takeTrick(after, events);
}

export function callDouble(state: MoonState, seat: Seat, call: boolean): MoonApplied {
  const after: MoonState = { ...state, callPending: false, doubleCalled: call, turn: nextSeat(MOON_SEAT_RING, seat) };
  return ok(after, [{ type: "doubleCall", seat, call }]);
}

function takeTrick(state: MoonState, events: readonly MoonEvent[]): MoonApplied {
  const taken = takenTrick(state.trick, bidding(state).contract, () => 1);
  const tricks = [...state.tricks, taken];
  const after: MoonState = { ...state, tricks, trick: [], doubleCalled: false, turn: taken.winner };
  const withTrick: MoonEvent[] = [...events, { type: "trickWon", seat: taken.winner, points: taken.points }];
  return tricks.length < MOON_HAND_SIZE ? ok(after, withTrick) : endHand(after, tricksTaken(tricks), null, withTrick);
}

/** How many of `tricks` each seat took. */
export function tricksTaken(tricks: readonly Trick[]): PerSeat<number> {
  return seatsOf(MOON_SEAT_RING).map((seat) => tricks.filter((t) => t.winner === seat).length);
}

/** The lay-down: a player (any seat, R-068) shows their hand and takes every trick left, the one being played included. */
export function layDown(state: MoonState, seat: Seat): MoonApplied {
  const taken = tricksTaken(state.tricks);
  taken[seat] = atSeat(taken, seat) + MOON_HAND_SIZE - state.tricks.length;
  const claim = moonLayDownClaim(state, seat) ?? undefined;
  const events: MoonEvent[] = [
    { type: "laidDown", seat, hand: atSeat(state.hands, seat), ...(claim === undefined ? {} : { claim }) },
  ];
  return endHand(state, taken, { seat, claim }, events);
}

/**
 * What each seat scores for a hand (RULES-MOON.md 6.2). Made: the bidder scores the bid (not their tricks), each other
 * player their own tricks. Failed: the bidder scores 0, each other player their tricks plus the bid. A shoot made is
 * worth 21; failed, -21 to the bidder while the others score their tricks.
 */
export function handScores(bid: MoonBid, bidder: Seat, tricks: PerSeat<number>): { made: boolean; scored: number[] } {
  const made = atSeat(tricks, bidder) >= bid.tricks;
  const scored = tricks.map((taken, seat) => {
    if (seat === bidder) {
      if (bid.shoot) return made ? SHOOT_POINTS : -SHOOT_POINTS;
      return made ? bid.tricks : 0;
    }
    return made || bid.shoot ? taken : taken + bid.tricks;
  });
  return { made, scored };
}

/** The game's winner after a hand: the one top score once it reaches 21; nobody yet, or on a tie for the top. */
export function gameWinner(scores: PerSeat<number>): Seat | null {
  const top = Math.max(...scores);
  const leaders = seatsOf(MOON_SEAT_RING).filter((seat) => atSeat(scores, seat) === top);
  const [leader] = leaders;
  return top >= GAME_POINTS && leaders.length === 1 && leader !== undefined ? leader : null;
}

/** Who laid down to end a hand, and why it was certain; null when every trick was played. */
type LaidDown = { readonly seat: Seat; readonly claim: LayDownClaim | undefined } | null;

function endHand(state: MoonState, tricks: PerSeat<number>, down: LaidDown, events: MoonEvent[]): MoonApplied {
  const { bidder, bid, contract } = bidding(state);
  const { made, scored } = handScores(bid, bidder, tricks);
  const laidDown = down?.seat ?? null;
  const claim = down?.claim === undefined ? {} : { claim: down.claim };
  const result: MoonHandResult = {
    bidder,
    bid,
    contract,
    made,
    tricks,
    scored,
    laidDown,
    ...claim,
    unplayed: state.hands,
  };
  const scores = seatsOf(MOON_SEAT_RING).map((seat) => atSeat(state.scores, seat) + atSeat(scored, seat));
  const ended: MoonEvent[] = [...events, { type: "handEnded", result }];
  const winner = gameWinner(scores);
  if (winner === null) return ok({ ...state, scores, result, phase: "handOver" }, ended);
  const over: MoonState = { ...state, scores, result, phase: "gameOver", winner };
  return ok(over, [...ended, { type: "gameEnded", winner, scores }]);
}
