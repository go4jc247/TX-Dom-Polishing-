// The play of a hand: playing tiles, Call for the Double, lay-down, taking tricks, and scoring the hand the moment
// its result is decided (docs/RULES-T42.md sections 3.5, 4 and 5; RULES-TN51.md 4 and 5).

import type { PerTeam, Seat } from "../seats.ts";
import { atSeat, nextSeat, teamOf } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { countPoints, isDouble } from "../tiles.ts";
import type { Contract, Suit } from "../core/contract.ts";
import { isTrump, ledSuit, legalPlays, trickWinner } from "../core/contract.ts";
import type { LayDownClaim } from "../core/laydown.ts";
import type { SureView } from "../core/laydown.ts";
import { hiddenFrom, mayLayDown, nelloSafe, outnumbers, sureTricks, sweepKeys } from "../core/laydown.ts";
import { takenTrick, trickIsComplete, withPlay } from "../core/trick.ts";
import type { Bid } from "./bidding.ts";
import type { Options } from "./options.ts";
import type { Ruleset } from "./ruleset.ts";
import { rulesetOf } from "./rulesets.ts";
import type { ApplyResult, GameEvent, GameState, HandOutcome } from "./state.ts";
import { fail, ok } from "./state.ts";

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
  const hand = atSeat(state.hands, seat);
  return legalPlays(hand, lead, bidding(state).contract, { forceTrumpDouble: state.doubleCalled });
}

/** Whether `seat` may lay down now (any seat, their turn or not, R-068) with a claim that is certain. */
export function canLayDown(state: GameState, seat: Seat): boolean {
  return layDownClaim(state, seat) !== null;
}

/**
 * Why `seat` may lay down now, or null: every trick left (R-068), or, in a points bid, sure trump tricks whose points
 * alone make the bid for the bidder's side or set it for the other side (John, 2026-12-07).
 */
export function layDownClaim(state: GameState, seat: Seat): LayDownClaim | null {
  if (state.options.playEveryTrick === true) return null;
  const nello = nelloClaim(state, seat);
  if (nello !== null) return nello;
  const set = rulesetOf(state.game).tiles;
  if (mayLayDown(state, seat, set)) {
    const { keys, wins, answers } = sweepKeys(state, seat, set);
    const contract = state.contract ?? { kind: "noTrump" };
    const trumpsOut = hiddenFrom(state, seat, set).filter((t) => isTrump(t, contract)).length;
    const told = { ...(wins === null ? {} : { wins, ...ledOf(state) }), ...(answers === undefined ? {} : { answers }) };
    return { kind: "sweep", keys, ...told, trumpsOut };
  }
  return sureClaim(state, seat);
}

/**
 * A Nello bidder's lay-down (John, 2026-12-09): as soon as a defender has the lead, the trick on the table not the
 * bidder's to win (a defender's tile beats theirs, or a defender led and the bidder hasn't played yet), and none of
 * the bidder's tiles can ever take a trick (core/laydown.ts nelloSafe). Never at the bidder's own first lead, before
 * anyone follows: both defenders might be void in its suit, and the bidder would take it.
 */
function nelloClaim(state: GameState, seat: Seat): LayDownClaim | null {
  const { contract, trick } = state;
  if (contract?.kind !== "nello" || !defenderLeads(state, seat, contract)) return null;
  const hand = atSeat(state.hands, seat);
  const lead = trick.some((p) => p.seat === seat) ? [] : trick.slice(0, 1).map((p) => p.tile);
  const out = [...hiddenFrom(state, seat, rulesetOf(state.game).tiles), ...lead];
  return hand.length > 0 && nelloSafe(hand, out, contract) ? { kind: "nello", keys: hand } : null;
}

/** Whether `seat` bid the Nello being played and a defender has the lead now (see nelloClaim). */
function defenderLeads(state: GameState, seat: Seat, contract: Contract): boolean {
  const { trick } = state;
  if (state.phase !== "play" || state.high?.seat !== seat) return false;
  if (trick.some((p) => p.seat === seat)) return trickWinner(trick, contract).seat !== seat;
  return trick.length > 0 || state.turn !== seat;
}

/**
 * The sure-tricks claim of `seat` (John): sure tricks (a tile taking the trick on the table now, trumps no hidden tile
 * outranks) or more trumps than are out of sight, when their points alone decide the bid.
 */
function sureClaim(state: GameState, seat: Seat): LayDownClaim | null {
  const { contract } = state;
  if (state.phase !== "play" || state.callPending || contract === null || contract.kind === "nello") return null;
  const view = sureView(state, seat, contract);
  return sureTricksClaim(state, view) ?? outnumberClaim(state, view);
}

function sureTricksClaim(state: GameState, view: SureView): LayDownClaim | null {
  const sure = sureTricks(view);
  const outcome = sure === null ? null : decides(state, view.seat, sure.points);
  if (sure === null || outcome === null) return null;
  const wins = sure.wins === null ? {} : { wins: sure.wins, ...ledOf(state) };
  const counted = sure.counted.length === 0 ? {} : { counted: sure.counted };
  const before = state.points[teamOf(view.seat)];
  return { kind: "sure", keys: sure.keys, ...wins, ...counted, points: sure.points, before, outcome };
}

function outnumberClaim(state: GameState, view: SureView): LayDownClaim | null {
  const more = outnumbers(view);
  const outcome = more === null ? null : decides(state, view.seat, more.tricks);
  const before = state.points[teamOf(view.seat)];
  return more === null || outcome === null
    ? null
    : { kind: "outnumber", ...more, points: more.tricks, before, outcome };
}

/** The suit led to the trick on the table, for a claim's reason; nothing when no trick is led. */
function ledOf(state: GameState): { led?: Suit } {
  const lead = state.trick[0]?.tile;
  return lead === undefined || state.contract === null ? {} : { led: ledSuit(lead, state.contract) };
}

/** What `seat` sees of the hand being played, for a sure-tricks claim. */
function sureView(state: GameState, seat: Seat, contract: Contract): SureView {
  const hand = atSeat(state.hands, seat);
  const { trick } = state;
  const lead = trick[0]?.tile ?? null;
  const toPlay = !trick.some((p) => p.seat === seat) && (lead !== null || state.turn === seat);
  const inPlay = rulesetOf(state.game).seatRing.seats - state.sittingOut.length;
  return {
    seat,
    rival: nextToPlay(state, seat),
    hand,
    trick,
    mayPlay: toPlay ? legalPlays(hand, lead, contract, { forceTrumpDouble: state.doubleCalled }) : [],
    hidden: hiddenFrom(state, seat, rulesetOf(state.game).tiles),
    othersToPlay: inPlay - trick.length - (toPlay ? 1 : 0),
    contract,
    worth: trickPoints,
  };
}

/** Whether `points` more for `seat`'s team make the bid (the bidder's side) or set it (the other side), or neither. */
function decides(state: GameState, seat: Seat, points: number): "made" | "set" | null {
  const { bidder, bid } = bidding(state);
  const ours = state.points[teamOf(seat)] + points;
  if (teamOf(seat) === teamOf(bidder)) return ours >= bid.points ? "made" : null;
  return ours > rulesetOf(state.game).allPoints - bid.points ? "set" : null;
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

/** The next seat to play after `seat`, passing over the seats sitting out. */
function nextToPlay(state: GameState, seat: Seat): Seat {
  return nextSeat(rulesetOf(state.game).seatRing, seat, state.sittingOut);
}

export function playTile(state: GameState, seat: Seat, tile: Tile): ApplyResult {
  if (state.callPending) return fail("illegal", "Decide whether to call for the double first");
  if (!playableTiles(state, seat).includes(tile)) return fail("illegal", "You can't play that tile now");
  const { hands, trick } = withPlay(state.hands, state.trick, { seat, tile });
  const after: GameState = { ...state, hands, trick };
  const events: GameEvent[] = [{ type: "played", seat, tile }];
  const { contract } = bidding(state);
  if (trick.length === 1 && offersCall(state.options, contract, state.tricks.length, tile))
    return ok({ ...after, callPending: true }, events);
  const inPlay = rulesetOf(state.game).seatRing.seats - state.sittingOut.length;
  if (!trickIsComplete(trick, inPlay)) return ok({ ...after, turn: nextToPlay(state, seat) }, events);
  return takeTrick(after, events);
}

export function callDouble(state: GameState, seat: Seat, call: boolean): ApplyResult {
  if (!state.callPending) return fail("illegal", "There is no call to make now");
  const after: GameState = {
    ...state,
    callPending: false,
    doubleCalled: call,
    turn: nextToPlay(state, seat),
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
  const taken = takenTrick(state.trick, contract, trickPoints);
  const { winner, points } = taken;
  const after: GameState = {
    ...state,
    tricks: [...state.tricks, taken],
    trick: [],
    points: addPoints(state.points, winner, points),
    doubleCalled: false,
    turn: winner,
  };
  const withTrick: GameEvent[] = [...events, { type: "trickWon", seat: winner, points }];
  const outcome = decided(rulesetOf(state.game), after);
  return outcome === null ? ok(after, withTrick) : endHand(after, outcome, null, withTrick);
}

/** The hand's result once nothing left to play can change it (with every trick played: after the last), else null. */
function decided(rules: Ruleset, state: GameState): HandOutcome | null {
  const { bidder, bid, contract } = bidding(state);
  if (state.options.playEveryTrick === true && state.tricks.length < rules.handSize) return null;
  if (contract.kind === "nello") {
    if (state.tricks.some((t) => t.winner === bidder)) return "nelloCaught";
    return state.tricks.length === rules.handSize ? "nelloMade" : null;
  }
  const ours = state.points[teamOf(bidder)];
  const unclaimed = rules.allPoints - state.points[0] - state.points[1];
  if (ours >= bid.points) return "made";
  return ours + unclaimed < bid.points ? "set" : null;
}

export function layDown(state: GameState, seat: Seat): ApplyResult {
  const claim = layDownClaim(state, seat);
  if (claim === null) return fail("illegal", "A lay-down isn't certain to win every trick or decide the bid");
  const rules = rulesetOf(state.game);
  const events: GameEvent[] = [{ type: "laidDown", seat, hand: atSeat(state.hands, seat), claim }];
  // A Nello bidder who can take no trick has made the Nello; there are no points to share.
  if (claim.kind === "nello") return endHand(state, "nelloMade", seat, events, claim);
  if (claim.kind !== "sweep") {
    // the sure tricks' points go to the seat's team; the bid is decided, so the rest isn't played
    const after = { ...state, points: addPoints(state.points, seat, claim.points) };
    return endHand(after, claim.outcome, seat, events, claim);
  }
  // Every trick left goes to the seat's team (R-068: any seat may lay down), the one being played included.
  const tricksLeft = rules.handSize - state.tricks.length;
  const onTable = state.trick.map((p) => p.tile);
  const points = addPoints(state.points, seat, tricksLeft + countOf([...state.hands.flat(), ...onTable]));
  const after = { ...state, points };
  return endHand(after, decided(rules, after) ?? "made", seat, events, claim);
}

function endHand(
  state: GameState,
  outcome: HandOutcome,
  laidDown: Seat | null,
  events: GameEvent[],
  claim?: LayDownClaim,
): ApplyResult {
  const { bidder, bid, contract } = bidding(state);
  const bidderWon = outcome === "made" || outcome === "nelloMade";
  const team = bidderWon ? teamOf(bidder) : teamOf(nextSeat(rulesetOf(state.game).seatRing, bidder));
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
    ...(claim === undefined ? {} : { claim }),
  };
  const ended: GameEvent[] = [...events, { type: "handEnded", result }];
  if (marks[team] < state.options.marksToWin) return ok({ ...state, marks, result, phase: "handOver" }, ended);
  const over: GameState = { ...state, marks, result, phase: "gameOver", winner: team };
  return ok(over, [...ended, { type: "gameEnded", winner: team, marks }]);
}
