// The play of a hand: playing tiles, Call for the Double, lay-down, taking tricks, and scoring the hand the moment
// its result is decided (docs/RULES-T42.md sections 3.5, 4 and 5).

import type { PerTeam, Seat } from "../seats.ts";
import { nextSeat, teamOf } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { countPoints, DOUBLE_SIX, isDouble } from "../tiles.ts";
import type { Bid } from "./bidding.ts";
import { ALL_POINTS } from "./bidding.ts";
import type { Contract } from "../core/contract.ts";
import { isTrump, legalPlays, trickWinner } from "../core/contract.ts";
import { layDownIsCertain } from "../core/laydown.ts";
import type { Options } from "./options.ts";
import type { ApplyResult, GameEvent, GameState, HandOutcome } from "./state.ts";
import { fail, ok } from "./state.ts";

export const TRICKS_PER_HAND = 7;

interface Bidding {
  readonly bidder: Seat;
  readonly bid: Bid;
  readonly contract: Contract;
}

/** The bidder, winning bid and contract of a hand in play (an error if called outside play). */
function bidding(state: GameState): Bidding {
  const bid = state.high?.bid ?? null;
  if (state.high === null || bid === null || state.contract === null) throw new Error("no hand is being played");
  return { bidder: state.high.seat, bid, contract: state.contract };
}

/** The tiles `seat` may play now (none when it isn't their turn to play a tile). */
export function playableTiles(state: GameState, seat: Seat): Tile[] {
  if (state.phase !== "play" || seat !== state.turn || state.callPending) return [];
  const lead = state.trick[0]?.tile ?? null;
  return legalPlays(state.hands[seat], lead, bidding(state).contract, { forceTrumpDouble: state.doubleCalled });
}

function playedTiles(state: GameState): Tile[] {
  return [...state.tricks.flatMap((t) => t.plays), ...state.trick].map((p) => p.tile);
}

/** Whether `seat` may lay down now: the bidder, about to lead, with a claim that is certain. */
export function canLayDown(state: GameState, seat: Seat): boolean {
  if (state.phase !== "play" || state.trick.length > 0 || state.callPending || seat !== state.turn) return false;
  const { bidder, contract } = bidding(state);
  const hand = state.hands[bidder];
  if (seat !== bidder || hand.length < 2) return false;
  const seen = new Set([...hand, ...playedTiles(state)]);
  return layDownIsCertain(
    hand,
    DOUBLE_SIX.filter((t) => !seen.has(t)),
    contract,
  );
}

/**
 * Call for the Double is offered after the bidder's first lead when it is a trump other than the double. It is offered
 * whether or not the bidder holds the double (calling it then changes nothing), because offering it only when they
 * don't would tell every seat where the double is. Exported so a client can follow the turn from the events alone.
 */
export function offersCall(options: Options, contract: Contract, tricksTaken: number, lead: Tile): boolean {
  if (!options.callForDouble || contract.kind !== "pip" || tricksTaken > 0) return false;
  return isTrump(lead, contract) && !isDouble(lead);
}

function seatsInPlay(state: GameState): number {
  return state.sittingOut === null ? 4 : 3;
}

export function playTile(state: GameState, seat: Seat, tile: Tile): ApplyResult {
  if (state.callPending) return fail("illegal", "Decide whether to call for the double first");
  if (!playableTiles(state, seat).includes(tile)) return fail("illegal", "You can't play that tile now");
  const hands = [...state.hands] as GameState["hands"];
  hands[seat] = state.hands[seat].filter((t) => t !== tile);
  const trick = [...state.trick, { seat, tile }];
  const after: GameState = { ...state, hands, trick };
  const events: GameEvent[] = [{ type: "played", seat, tile }];
  const { contract } = bidding(state);
  if (trick.length === 1 && offersCall(state.options, contract, state.tricks.length, tile))
    return ok({ ...after, callPending: true }, events);
  if (trick.length < seatsInPlay(state)) return ok({ ...after, turn: nextSeat(seat, state.sittingOut) }, events);
  return takeTrick(after, events);
}

export function callDouble(state: GameState, seat: Seat, call: boolean): ApplyResult {
  if (!state.callPending) return fail("illegal", "There is no call to make now");
  const after: GameState = {
    ...state,
    callPending: false,
    doubleCalled: call,
    turn: nextSeat(seat, state.sittingOut),
  };
  return ok(after, [{ type: "doubleCall", seat, call }]);
}

function addPoints(points: PerTeam<number>, seat: Seat, add: number): PerTeam<number> {
  const out: PerTeam<number> = [...points];
  out[teamOf(seat)] += add;
  return out;
}

function countOf(tiles: readonly Tile[]): number {
  return tiles.reduce((sum, t) => sum + countPoints(t), 0);
}

/** A trick is worth 1 point plus the count on its tiles. */
export function trickPoints(tiles: readonly Tile[]): number {
  return 1 + countOf(tiles);
}

function takeTrick(state: GameState, events: GameEvent[]): ApplyResult {
  const { contract } = bidding(state);
  const winner = trickWinner(state.trick, contract).seat;
  const points = trickPoints(state.trick.map((p) => p.tile));
  const after: GameState = {
    ...state,
    tricks: [...state.tricks, { plays: state.trick, winner, points }],
    trick: [],
    points: addPoints(state.points, winner, points),
    doubleCalled: false,
    turn: winner,
  };
  const withTrick: GameEvent[] = [...events, { type: "trickWon", seat: winner, points }];
  const outcome = decided(after);
  return outcome === null ? ok(after, withTrick) : endHand(after, outcome, false, withTrick);
}

/** The hand's result once nothing left to play can change it, else null. */
function decided(state: GameState): HandOutcome | null {
  const { bidder, bid, contract } = bidding(state);
  if (contract.kind === "nello") {
    if (state.tricks.some((t) => t.winner === bidder)) return "nelloCaught";
    return state.tricks.length === TRICKS_PER_HAND ? "nelloMade" : null;
  }
  const ours = state.points[teamOf(bidder)];
  const unclaimed = ALL_POINTS - state.points[0] - state.points[1];
  if (ours >= bid.points) return "made";
  return ours + unclaimed < bid.points ? "set" : null;
}

export function layDown(state: GameState, seat: Seat): ApplyResult {
  if (!canLayDown(state, seat)) return fail("illegal", "A lay-down isn't certain to win every trick");
  const tricksLeft = TRICKS_PER_HAND - state.tricks.length;
  const points = addPoints(state.points, seat, tricksLeft + countOf(state.hands.flat()));
  const events: GameEvent[] = [{ type: "laidDown", seat, hand: state.hands[seat] }];
  return endHand({ ...state, points }, "made", true, events);
}

function endHand(state: GameState, outcome: HandOutcome, laidDown: boolean, events: GameEvent[]): ApplyResult {
  const { bidder, bid, contract } = bidding(state);
  const bidderWon = outcome === "made" || outcome === "nelloMade";
  const team = bidderWon ? teamOf(bidder) : teamOf(nextSeat(bidder));
  const marks: PerTeam<number> = [...state.marks];
  marks[team] += bid.marks;
  const result = {
    bidder,
    bid,
    contract,
    outcome,
    team,
    marks: bid.marks,
    points: state.points,
    laidDown,
    unplayed: state.hands,
  };
  const ended: GameEvent[] = [...events, { type: "handEnded", result }];
  if (marks[team] < state.options.marksToWin) return ok({ ...state, marks, result, phase: "handOver" }, ended);
  const over: GameState = { ...state, marks, result, phase: "gameOver", winner: team };
  return ok(over, [...ended, { type: "gameEnded", winner: team, marks }]);
}
