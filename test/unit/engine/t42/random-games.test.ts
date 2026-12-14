// Random games of each partnership game (Texas 42, Tennessee 51): every seat picks a random legal move until someone
// wins. After every move the engine's invariants must hold, a random move that isn't listed as legal must be refused,
// no seat's view may show another seat's tiles, and the seats sitting out a Nello never move. The same seed and moves
// must always give the same game, and the state must survive a JSON round trip.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Seed } from "../../../../src/engine/rng.ts";
import type { Seat } from "../../../../src/engine/seats.ts";
import { atSeat, seatsOf, teamOf } from "../../../../src/engine/seats.ts";
import { rulesetOf } from "../../../../src/engine/t42/rulesets.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { countPoints } from "../../../../src/engine/tiles.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { isTrump, rankIn } from "../../../../src/engine/core/contract.ts";
import { layDownClaim } from "../../../../src/engine/t42/play.ts";
import type { LayDownClaim } from "../../../../src/engine/core/laydown.ts";
import { hiddenFrom, layDownIsCertain } from "../../../../src/engine/core/laydown.ts";
import { apply, applyHost, newGame } from "../../../../src/engine/t42/game.ts";
import type { Ruleset } from "../../../../src/engine/t42/ruleset.ts";
import { opponentsOf, T42, teamMatesOf } from "../../../../src/engine/t42/ruleset.ts";
import { TN51 } from "../../../../src/engine/tn51/ruleset.ts";
import { legalActions } from "../../../../src/engine/t42/moves.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS, MARKS_TO_WIN_CHOICES } from "../../../../src/engine/t42/options.ts";
import type { Action, GameEvent, GameState, HostAction } from "../../../../src/engine/t42/state.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { games } from "../../scale.ts";
import { actionKey, Dice, EVERY_PIP_AND_TILE, SHARED_MOVES, tilesIn } from "../random-play.ts";
import { accepted } from "./fixtures.ts";

const GAMES = games(80, 400);

/** Malformed moves a client could send; each must be refused, never applied or thrown on. */
const MALFORMED: readonly unknown[] = [
  null,
  "pass",
  7,
  [],
  {},
  { type: "toString" },
  { type: "bogus" },
  { type: "bid" },
  { type: "bid", bid: { points: "30", marks: 1, nello: false } },
  { type: "bid", bid: { points: 30, marks: 1, nello: "yes" } },
  { type: "bid", bid: { points: 30, marks: 1 } },
  { type: "bid", bid: { points: 31.5, marks: 1, nello: false } },
  { type: "contract" },
  { type: "contract", contract: { kind: "pip", pip: "6" } },
  { type: "contract", contract: { kind: "pip" } },
  { type: "contract", contract: { kind: "bogus" } },
  { type: "contract", contract: { kind: "doubles" } },
  { type: "contract", contract: { kind: "nello", doublesOwnSuit: "yes" } },
  { type: "callDouble" },
  { type: "callDouble", call: "yes" },
  { type: "play" },
  { type: "play", tile: "88" },
  { type: "play", tile: 66 },
];

const NELLOS: readonly Contract[] = [
  { kind: "nello", doublesOwnSuit: true },
  { kind: "nello", doublesOwnSuit: false },
];

/** A Nello naming each seat as the opponent to sit out: offered only where the game has the bidder pick one. */
function nellosWithOpponents(rules: Ruleset): Action[] {
  if (!rules.nelloOpponentSitsOut) return [];
  return NELLOS.flatMap((contract) =>
    seatsOf(rules.seatRing).map((opponentOut): Action => ({ type: "contract", contract, opponentOut })),
  );
}

/** Every action anyone could ever send in `rules`' game, legal or not, with the tiles and bids of both games. */
function universe(rules: Ruleset): unknown[] {
  return [
    ...MALFORMED,
    ...SHARED_MOVES,
    ...NELLOS.map((contract): Action => ({ type: "contract", contract })),
    ...nellosWithOpponents(rules),
    ...EVERY_PIP_AND_TILE,
    ...Array.from({ length: 22 }, (_, i): Action => ({ type: "bid", bid: { points: 30 + i, marks: 1, nello: false } })),
    ...[42, 51].flatMap((points) =>
      [1, 2, 3, 4, 5].flatMap((marks) =>
        [false, true].map((nello): Action => ({ type: "bid", bid: { points, marks, nello } })),
      ),
    ),
  ];
}

function randomOptions(dice: Dice): Options {
  return {
    marksToWin: dice.pick(MARKS_TO_WIN_CHOICES),
    botSignal: dice.below(2) === 0,
    callForDouble: dice.below(2) === 0,
    mustDeclareNello: dice.below(2) === 0,
    nelloDoubles: dice.pick(["regular", "ownSuit", "bidderPicks"] as const),
    doublesFollowMe: dice.pick(["on", "off", "bidderPicks"] as const),
  };
}

/** One game's rules and what its games have reached, so each test proves it exercised every path. */
interface Run {
  readonly rules: Ruleset;
  readonly universe: readonly unknown[];
  /** Event types and hand outcomes the games reached. */
  readonly seen: Set<string>;
}

/**
 * The points a hand's teams hold: every point after a sweeping lay-down, the tricks plus the claimed trumps' points
 * after a sure claim (John), else (a Nello lay-down too) just the tricks.
 */
function expectedTotal(rules: Ruleset, state: GameState, trickPoints: number): number {
  const result = state.result;
  if (result === null || result.laidDown === null) return trickPoints;
  const claim = result.claim;
  if (claim?.kind === "nello") return trickPoints;
  return claim !== undefined && claim.kind !== "sweep" ? trickPoints + claim.points : rules.allPoints;
}

function checkTiles({ rules }: Run, state: GameState): void {
  const played = [...state.tricks.flatMap((t) => t.plays), ...state.trick].map((p) => p.tile);
  const all = [...state.hands.flat(), ...played];
  assert.deepEqual([...all].sort(), [...rules.tiles].sort(), "every tile of the set, each once");
  const trickPoints = state.tricks.reduce((sum, t) => sum + t.points, 0);
  const total = state.points[0] + state.points[1];
  assert.ok(total <= rules.allPoints, `never more than ${rules.allPoints} points`);
  assert.equal(total, expectedTotal(rules, state, trickPoints), "the points taken");
  if ((state.result?.laidDown ?? null) !== null) return;
  const left = [...state.hands.flat(), ...state.trick.map((p) => p.tile)].reduce((sum, t) => sum + countPoints(t), 0);
  const tricksLeft = rules.handSize - state.tricks.length;
  assert.equal(total + left + tricksLeft, rules.allPoints, `${rules.allPoints} points in a hand, won or still to win`);
}

/** Events show only tiles already on the table, except a lay-down and a hand's end, which reveal hands by rule. */
function checkEventTiles(events: readonly GameEvent[], after: GameState): void {
  const played = new Set([...after.tricks.flatMap((t) => t.plays), ...after.trick].map((p) => p.tile));
  for (const e of events) {
    if (e.type === "laidDown" || e.type === "handEnded") continue;
    for (const t of tilesIn(e, new Set())) assert.ok(played.has(t), `${e.type} shows ${t}, which isn't played`);
  }
}

function checkViews({ rules }: Run, state: GameState): void {
  // Once a hand's result is out, every seat may see the tiles it shows; until then (thrown-in hands too) nobody may.
  if (state.result !== null || state.phase === "gameOver") return;
  const seats = seatsOf(rules.seatRing);
  for (const seat of seats) {
    const seatView = view(state, seat);
    assert.ok(!("hands" in seatView), "a view never carries the hands");
    const seen = tilesIn(seatView, new Set());
    const others = seats.filter((s) => s !== seat).flatMap((s) => atSeat(state.hands, s));
    assert.ok(!others.some((t) => seen.has(t)), `seat ${seat}'s view shows another seat's tile`);
  }
}

function checkHandEnd(before: GameState, events: readonly GameEvent[], after: GameState): void {
  const ended = events.find((e) => e.type === "handEnded");
  if (ended?.type !== "handEnded") return;
  const { result } = ended;
  const gained = [after.marks[0] - before.marks[0], after.marks[1] - before.marks[1]];
  assert.equal(gained[result.team], result.bid.marks, "the bid's marks go to the scoring team");
  assert.equal(gained[1 - result.team], 0, "the other team gains nothing");
  const bidderWon = result.outcome === "made" || result.outcome === "nelloMade";
  assert.equal(result.team === teamOf(result.bidder), bidderWon);
  if (after.phase === "gameOver") assert.ok(after.marks[result.team] >= after.options.marksToWin);
  else assert.ok(after.marks.every((m) => m < after.options.marksToWin));
}

/** How the hand stands now from the public record alone: decided one way, or still open. */
function decidedNow({ rules }: Run, state: GameState): string | null {
  const { high, contract } = state;
  if (high === null || high.bid === null || contract === null) return null;
  const team = teamOf(high.seat);
  if (contract.kind === "nello") {
    if (state.tricks.some((t) => t.winner === high.seat)) return "nelloCaught";
    return state.tricks.length === rules.handSize ? "nelloMade" : null;
  }
  const ours = state.points[team];
  const unclaimed = rules.allPoints - state.points[0] - state.points[1];
  if (ours >= high.bid.points) return "made";
  return ours + unclaimed < high.bid.points ? "set" : null;
}
function checkDecided(run: Run, events: readonly GameEvent[], after: GameState): void {
  if (!events.some((e) => e.type === "trickWon")) return;
  const ended = events.find((e) => e.type === "handEnded");
  const outcome = ended?.type === "handEnded" ? ended.result.outcome : null;
  assert.equal(outcome, decidedNow(run, after), "a hand ends the moment its result is decided, with that result");
}

/** In Nello the bidder's team-mates sit out, and one opponent where the game has the bidder pick one; else nobody. */
function checkSittingOut({ rules }: Run, state: GameState): void {
  if (state.phase !== "play" || state.contract === null || state.high === null) return;
  if (state.contract.kind !== "nello") return assert.deepEqual(state.sittingOut, [], "nobody sits out");
  const bidder = state.high.seat;
  const mates = teamMatesOf(rules, bidder);
  const opponents = state.sittingOut.filter((s) => opponentsOf(rules, bidder).includes(s));
  assert.deepEqual(
    state.sittingOut.filter((s) => mates.includes(s)),
    mates,
    "the bidder's team-mates sit out",
  );
  assert.equal(opponents.length, rules.nelloOpponentSitsOut ? 1 : 0, "the opponents sitting out");
  assert.equal(state.sittingOut.length, mates.length + opponents.length, "nobody else sits out");
  assert.ok(!state.sittingOut.includes(state.turn), "a seat sitting out never has the turn");
}

/** A seat sitting out never plays a tile or calls. */
function checkSatOutStill(before: GameState, events: readonly GameEvent[]): void {
  for (const e of events) {
    if (e.type === "played" || e.type === "doubleCall") {
      assert.ok(!before.sittingOut.includes(e.seat), `seat ${e.seat} sits out but moved`);
    }
  }
}

function checkRefusals(run: Run, state: GameState, dice: Dice): void {
  const seat = dice.pick(seatsOf(run.rules.seatRing));
  const legal = legalActions(state, seat);
  const action = dice.pick(run.universe);
  const asked = actionKey(action);
  if (legal.some((a) => actionKey(a) === asked)) return;
  assert.equal(apply(state, seat, action).ok, false, `${asked} by seat ${seat} should be refused`);
}

/** A legal move with an extra field is applied as the listed move, so the extra field is never stored. */
function checkPadding(state: GameState, dice: Dice): void {
  const legal = legalActions(state, state.turn);
  if (legal.length === 0) return;
  const move = dice.pick(legal);
  const padded: Action = Object.assign({ extra: "ignored" }, move);
  const result = accepted(apply(state, state.turn, padded), "a padded legal move");
  assert.ok(!JSON.stringify(result.state).includes("ignored"), "a client's extra field is never stored");
}

/** The claimant's next lead under the lay-down plan: the highest trump left, then anything. */
function layDownLead(state: GameState, legal: readonly Action[]): Action {
  const { contract } = state;
  const plays = legal.flatMap((a) => (a.type === "play" ? [a.tile] : []));
  const trumps = contract === null ? [] : plays.filter((t) => isTrump(t, contract));
  const rank = (t: Tile): number => (contract === null ? 0 : rankIn(t, "trump", contract));
  const [best] = trumps.sort((a, b) => rank(b) - rank(a));
  const tile = best ?? plays[0];
  if (tile === undefined) throw new Error("the claimant has nothing to lead");
  return { type: "play", tile };
}

/**
 * Whether `seat`'s play (`applied`) to a trick led by another keeps its claim standing: its team takes any trick it
 * ends, and while two tricks or more are left to it, it may still lay down for every trick; its last tile, when it is
 * to lead it, must be certain too (taking a trick with the 1-1 can leave a last 4-1 to lead into the 4-4).
 */
function keepsClaim(
  applied: { readonly state: GameState; readonly events: readonly GameEvent[] },
  seat: Seat,
): boolean {
  const { state, events } = applied;
  if (events.some((e) => e.type === "trickWon" && teamOf(e.seat) !== teamOf(seat))) return false;
  const inHand = atSeat(state.hands, seat).length + (state.trick.some((p) => p.seat === seat) ? 1 : 0);
  if (state.phase !== "play") return true;
  if (inHand >= 2) return layDownClaim(state, seat)?.kind === "sweep";
  // no lay-down is offered for one trick (R-068): a last tile to lead must still be certain to win it
  const leadsLast = state.trick.length === 0 && state.turn === seat && state.contract !== null;
  const hidden = hiddenFrom(state, seat, rulesetOf(state.game).tiles);
  return !leadsLast || layDownIsCertain(atSeat(state.hands, seat), hidden, state.contract ?? { kind: "noTrump" });
}

/**
 * The claimant's move: on lead, the lay-down plan; to a trick led by another, any tile that keeps its claim standing
 * (one always does when the claim was certain).
 */
function claimantMove(state: GameState, legal: readonly Action[], dice: Dice): Action {
  const plays = legal.filter((a) => a.type === "play");
  if (plays.length === 0) return dice.pick(legal);
  if (state.trick.length === 0) return layDownLead(state, plays);
  const keeping = plays.filter((a) => keepsClaim(accepted(apply(state, state.turn, a)), state.turn));
  assert.ok(keeping.length > 0, "a certain lay-down always has a play that keeps it certain");
  return dice.pick(keeping);
}

/**
 * When a lay-down is offered to any seat (R-068: on lead or not, their turn or not), playing the hand out instead
 * (that seat keeping its claim standing, everyone else playing anything legal) must give its team every trick, and the
 * hand the outcome the lay-down gives it: made when that seat's team bid, else set.
 */
function checkLayDownSound(rules: Ruleset, start: GameState, dice: Dice): void {
  const seats = seatsOf(rules.seatRing);
  const claimant = seats.find((s) => legalActions(start, s).some((a) => a.type === "layDown"));
  if (claimant === undefined) return;
  if (checkedOtherClaim(start, claimant, dice)) return;
  const laid = accepted(apply(start, claimant, { type: "layDown" }), "a lay-down").state.result;
  const bidder = start.high?.seat ?? claimant;
  assert.equal(laid?.outcome, teamOf(claimant) === teamOf(bidder) ? "made" : "set");
  const end = playedOut(start, claimant, dice);
  assert.equal(end.result?.outcome, laid?.outcome, "playing it out ends the hand as the lay-down did");
}

type SureClaim = Exclude<LayDownClaim, { kind: "sweep" | "nello" }>;

/** A claim other than a sweep (a Nello's, a sure claim's) checked its own way; false for a sweep. */
function checkedOtherClaim(start: GameState, claimant: Seat, dice: Dice): boolean {
  const claim = layDownClaim(start, claimant);
  if (claim === null || claim.kind === "sweep") return false;
  if (claim.kind === "nello") checkNelloClaim(start, claimant, dice);
  else checkSureClaim(start, claimant, claim, dice);
  return true;
}

/**
 * A Nello bidder's lay-down (John, 2026-12-09) makes the Nello, and playing it out at random instead, the bidder's
 * plays at random too, never gives the bidder a trick.
 */
function checkNelloClaim(start: GameState, bidder: Seat, dice: Dice): void {
  const laid = accepted(apply(start, bidder, { type: "layDown" }), "a Nello lay-down").state.result;
  assert.equal(laid?.outcome, "nelloMade");
  for (let run = 0; run < SURE_PLAYOUTS; run += 1) {
    let state = start;
    while (state.phase === "play") {
      const legal = legalActions(state, state.turn).filter((a) => a.type !== "layDown");
      state = accepted(apply(state, state.turn, dice.pick(legal))).state;
    }
    assert.equal(state.result?.outcome, "nelloMade", "a Nello bidder who laid down never takes a trick");
  }
}

/** How many random play-outs check each sure claim. */
const SURE_PLAYOUTS = 4;

/**
 * John's sure-tricks claims: the lay-down ends the hand made or set as claimed, and playing it out at random instead
 * (the claimant taking the trick on the table with the tile it names, if any) ends it the same way.
 */
function checkSureClaim(start: GameState, claimant: Seat, claim: SureClaim, dice: Dice): void {
  const { outcome } = claim;
  const wins = claim.kind === "sure" ? claim.wins : undefined;
  const laid = accepted(apply(start, claimant, { type: "layDown" }), "a lay-down").state.result;
  assert.equal(laid?.outcome, outcome);
  for (let run = 0; run < SURE_PLAYOUTS; run += 1) {
    let state = start;
    while (state.phase === "play") {
      const legal = legalActions(state, state.turn).filter((a) => a.type !== "layDown");
      // the claimant takes the trick on the table with the tile its claim names; every other play is at random
      const now = wins !== undefined && state.turn === claimant && state.tricks.length === start.tricks.length;
      state = accepted(apply(state, state.turn, now ? { type: "play", tile: wins } : dice.pick(legal))).state;
    }
    assert.equal(state.result?.outcome, outcome, "playing a sure claim out ends the hand as the lay-down did");
  }
}

/** The hand played out from `start`, the claimant keeping its claim standing; its team must take every trick. */
function playedOut(start: GameState, claimant: Seat, dice: Dice): GameState {
  let state = start;
  while (state.phase === "play") {
    const legal = legalActions(state, state.turn).filter((a) => a.type !== "layDown");
    const move = state.turn === claimant ? claimantMove(state, legal, dice) : dice.pick(legal);
    const result = accepted(apply(state, state.turn, move));
    for (const e of result.events) {
      if (e.type === "trickWon") assert.equal(teamOf(e.seat), teamOf(claimant), "a certain lay-down loses no trick");
    }
    state = result.state;
  }
  return state;
}

type Move = { readonly seat: Seat; readonly action: Action } | { readonly seat: "host"; readonly action: HostAction };

/**
 * Any legal move, but passing half the time while bidding, so whole hands get thrown in, and laying down half the
 * times it is offered: picked among the tiles at random, a lay-down would come up in a few hundred games, not tens.
 */
/**
 * A random bid: every bid may declare Nello (R-031), so half of the bids do; a random bidder declares one of them only
 * 1 time in 8, so trump hands and their lay-downs still come up as often as Nellos of every level.
 */
function randomBid(legal: readonly Action[], dice: Dice): Action {
  const nello = legal.filter((a) => a.type === "bid" && a.bid.nello);
  const plain = legal.filter((a) => !nello.includes(a));
  return dice.pick(nello.length > 0 && (plain.length === 0 || dice.below(8) === 0) ? nello : plain);
}

function randomMove(state: GameState, legal: readonly Action[], dice: Dice): Action {
  if (state.phase === "bidding") return dice.below(2) === 0 ? { type: "pass" } : randomBid(legal, dice);
  const layDown = legal.find((a) => a.type === "layDown");
  if (layDown !== undefined && dice.below(2) === 0) return layDown;
  return dice.pick(legal);
}

/** One step of the game; returns the move made. */
function step(run: Run, state: GameState, dice: Dice): [GameState, Move] {
  if (state.phase === "handOver") {
    const action: HostAction = { type: "nextHand", seed: dice.seed() };
    const dealt = accepted(applyHost(state, action), "dealing the next hand");
    return [dealt.state, { seat: "host", action }];
  }
  const others = seatsOf(run.rules.seatRing).filter((s) => s !== state.turn);
  const outOfTurn = others.filter((s) => legalActions(state, s).length > 0);
  for (const seat of outOfTurn) {
    const types = legalActions(state, seat).map((a) => a.type);
    assert.deepEqual(types, ["layDown"], "out of turn, only a lay-down (R-068)");
  }
  assert.ok(legalActions(state, state.turn).length > 0, `seat ${state.turn} has no move in ${state.phase}`);
  checkLayDownSound(run.rules, state, dice);
  // Half the time a seat may lay down out of turn, it does.
  const [early] = outOfTurn;
  const seat = early !== undefined && dice.below(2) === 0 ? early : state.turn;
  const action = randomMove(state, legalActions(state, seat), dice);
  const result = accepted(apply(state, seat, action), `legal ${actionKey(action)}`);
  checkHandEnd(state, result.events, result.state);
  checkDecided(run, result.events, result.state);
  checkEventTiles(result.events, result.state);
  checkSatOutStill(state, result.events);
  for (const e of result.events) run.seen.add(e.type === "handEnded" ? e.result.outcome : e.type);
  if (seat !== state.turn) run.seen.add("laidDownOutOfTurn");
  return [result.state, { seat, action }];
}

function replay(rules: Ruleset, options: Options, first: Seed, moves: readonly Move[]): GameState {
  let state = newGame(rules, options, first).state;
  for (const move of moves) {
    const result = move.seat === "host" ? applyHost(state, move.action) : apply(state, move.seat, move.action);
    state = accepted(result, "a replayed move").state;
  }
  return state;
}

function playGame(run: Run, seed: number): void {
  const dice = new Dice(seed);
  const options = seed === 0 ? DEFAULT_OPTIONS : randomOptions(dice);
  const first = dice.seed();
  let state = newGame(run.rules, options, first).state;
  const moves: Move[] = [];
  while (state.phase !== "gameOver") {
    assert.ok(moves.length < 20000, "the game ends");
    checkRefusals(run, state, dice);
    checkPadding(state, dice);
    let move: Move;
    [state, move] = step(run, state, dice);
    moves.push(move);
    checkTiles(run, state);
    checkViews(run, state);
    checkSittingOut(run, state);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state, "state survives JSON");
  }
  assert.deepEqual(replay(run.rules, options, first, moves), state, "the same seeds and moves give the same game");
}

for (const rules of [T42, TN51]) {
  test(`${GAMES} random ${rules.game} games keep every rule of the engine`, () => {
    const run: Run = { rules, universe: universe(rules), seen: new Set() };
    for (let seed = 0; seed < GAMES; seed++) playGame(run, seed);
    const expected = [
      "thrownIn",
      "doubleCall",
      "laidDown",
      "laidDownOutOfTurn",
      "made",
      "set",
      "nelloMade",
      "nelloCaught",
      "gameEnded",
    ];
    assert.deepEqual(
      expected.filter((what) => !run.seen.has(what)),
      [],
      "the random games reached every kind of hand",
    );
  });
}
