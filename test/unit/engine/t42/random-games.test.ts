// Random games: every seat picks a random legal move until someone wins. After every move the engine's invariants
// must hold, a random move that isn't listed as legal must be refused, and no seat's view may show another seat's
// tiles. The same seed and moves must always give the same game, and the state must survive a JSON round trip.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { RngState, Seed } from "../../../../src/engine/rng.ts";
import { next, seedRng } from "../../../../src/engine/rng.ts";
import type { Seat } from "../../../../src/engine/seats.ts";
import { atSeat, teamOf } from "../../../../src/engine/seats.ts";
import { SEATS } from "../../../../src/engine/t42/table.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { DOUBLE_SIX, isTile } from "../../../../src/engine/tiles.ts";
import { isTrump, rankIn } from "../../../../src/engine/core/contract.ts";
import { apply, applyHost, newGame } from "../../../../src/engine/t42/game.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import { legalActions } from "../../../../src/engine/t42/moves.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS, MARKS_TO_WIN_CHOICES } from "../../../../src/engine/t42/options.ts";
import type { Action, GameEvent, GameState, HostAction } from "../../../../src/engine/t42/state.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { accepted } from "./fixtures.ts";

const GAMES = 400;
/** Event types and hand outcomes the games reached, so the test proves it exercised every path. */
const SEEN = new Set<string>();

/** The same text for equal values whatever order their fields were written in. */
function actionKey(value: unknown): string {
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(actionKey).join(",")}]`;
  const fields = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
  return `{${fields.map(([k, v]) => `${k}:${actionKey(v)}`).join(",")}}`;
}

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
  { type: "play", tile: "77" },
  { type: "play", tile: 66 },
];

/** Every action anyone could ever send, legal or not. */
const UNIVERSE: readonly unknown[] = [
  ...MALFORMED,
  { type: "pass" },
  { type: "layDown" },
  { type: "callDouble", call: true },
  { type: "callDouble", call: false },
  { type: "contract", contract: { kind: "noTrump" } },
  { type: "contract", contract: { kind: "doubles", followMe: true } },
  { type: "contract", contract: { kind: "doubles", followMe: false } },
  { type: "contract", contract: { kind: "nello", doublesOwnSuit: true } },
  { type: "contract", contract: { kind: "nello", doublesOwnSuit: false } },
  ...([0, 1, 2, 3, 4, 5, 6] as const).map((pip): Action => ({ type: "contract", contract: { kind: "pip", pip } })),
  ...DOUBLE_SIX.map((tile): Action => ({ type: "play", tile })),
  ...Array.from({ length: 13 }, (_, i): Action => ({ type: "bid", bid: { points: 30 + i, marks: 1, nello: false } })),
  ...[1, 2, 3, 4, 5].flatMap((marks) =>
    [false, true].map((nello): Action => ({ type: "bid", bid: { points: 42, marks, nello } })),
  ),
];

class Dice {
  private state: RngState;
  constructor(seed: number) {
    this.state = seedRng([seed, 0, 0, 0]);
  }
  word(): number {
    const [r, after] = next(this.state);
    this.state = after;
    return r;
  }
  below(n: number): number {
    return this.word() % n;
  }
  /** A deal's seed, standing in for the host's crypto RNG. */
  seed(): Seed {
    return [this.word(), this.word(), this.word(), this.word()];
  }
  pick<T>(items: readonly T[]): T {
    const item = items[this.below(items.length)];
    if (item === undefined) throw new Error("pick from an empty list");
    return item;
  }
}

function randomOptions(dice: Dice): Options {
  return {
    marksToWin: dice.pick(MARKS_TO_WIN_CHOICES),
    callForDouble: dice.below(2) === 0,
    mustDeclareNello: dice.below(2) === 0,
    nelloRestrictFirst: dice.below(2) === 0,
    nelloDoubles: dice.pick(["regular", "ownSuit", "bidderPicks"] as const),
    doublesFollowMe: dice.pick(["on", "off", "bidderPicks"] as const),
  };
}

function checkTiles(state: GameState): void {
  const played = [...state.tricks.flatMap((t) => t.plays), ...state.trick].map((p) => p.tile);
  const all = [...state.hands.flat(), ...played];
  assert.deepEqual([...all].sort(), [...DOUBLE_SIX].sort(), "tiles are conserved");
  const trickPoints = state.tricks.reduce((sum, t) => sum + t.points, 0);
  const total = state.points[0] + state.points[1];
  assert.ok(total <= 42, "never more than 42 points");
  if (state.result?.laidDown === true) assert.equal(total, 42, "a lay-down takes every point");
  else assert.equal(total, trickPoints, "points come from tricks");
}

function tilesIn(value: unknown, out: Set<Tile>): Set<Tile> {
  if (isTile(value)) out.add(value);
  else if (Array.isArray(value)) for (const v of value) tilesIn(v, out);
  else if (typeof value === "object" && value !== null) for (const v of Object.values(value)) tilesIn(v, out);
  return out;
}

/** Events show only tiles already on the table, except a lay-down and a hand's end, which reveal hands by rule. */
function checkEventTiles(events: readonly GameEvent[], after: GameState): void {
  const played = new Set([...after.tricks.flatMap((t) => t.plays), ...after.trick].map((p) => p.tile));
  for (const e of events) {
    if (e.type === "laidDown" || e.type === "handEnded") continue;
    for (const t of tilesIn(e, new Set())) assert.ok(played.has(t), `${e.type} shows ${t}, which isn't played`);
  }
}

function checkViews(state: GameState): void {
  // Once a hand's result is out, every seat may see the tiles it shows; until then (thrown-in hands too) nobody may.
  if (state.result !== null || state.phase === "gameOver") return;
  for (const seat of SEATS) {
    const seatView = view(state, seat);
    assert.ok(!("hands" in seatView), "a view never carries the hands");
    const seen = tilesIn(seatView, new Set());
    const others = SEATS.filter((s) => s !== seat).flatMap((s) => atSeat(state.hands, s));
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
function decidedNow(state: GameState): string | null {
  const { high, contract } = state;
  if (high === null || high.bid === null || contract === null) return null;
  const team = teamOf(high.seat);
  if (contract.kind === "nello") {
    if (state.tricks.some((t) => teamOf(t.winner) === team)) return "nelloCaught";
    return state.tricks.length === 7 ? "nelloMade" : null;
  }
  const ours = state.points[team];
  const unclaimed = 42 - state.points[0] - state.points[1];
  if (ours >= high.bid.points) return "made";
  return ours + unclaimed < high.bid.points ? "set" : null;
}
function checkDecided(events: readonly GameEvent[], after: GameState): void {
  if (!events.some((e) => e.type === "trickWon")) return;
  const ended = events.find((e) => e.type === "handEnded");
  const outcome = ended?.type === "handEnded" ? ended.result.outcome : null;
  assert.equal(outcome, decidedNow(after), "a hand ends the moment its result is decided, with that result");
}

function checkRefusals(state: GameState, dice: Dice): void {
  const seat = dice.pick(SEATS);
  const legal = legalActions(state, seat);
  const action = dice.pick(UNIVERSE);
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

/** The bidder's next lead under the lay-down plan: the highest trump left, then anything. */
function layDownLead(state: GameState, legal: readonly Action[]): Action {
  const { contract } = state;
  const plays = legal.flatMap((a) => (a.type === "play" ? [a.tile] : []));
  const trumps = contract === null ? [] : plays.filter((t) => isTrump(t, contract));
  const rank = (t: Tile): number => (contract === null ? 0 : rankIn(t, "trump", contract));
  const [best] = trumps.sort((a, b) => rank(b) - rank(a));
  const tile = best ?? plays[0];
  if (tile === undefined) throw new Error("the bidder has nothing to lead");
  return { type: "play", tile };
}

/**
 * When a lay-down is offered, playing the hand out instead (the bidder leading trumps from the top, then the rest;
 * everyone else playing anything legal) must give the bidder's team every trick, so the claim was certain.
 */
function checkLayDownSound(start: GameState, dice: Dice): void {
  if (!legalActions(start, start.turn).some((a) => a.type === "layDown")) return;
  const bidder = start.turn;
  let state = start;
  while (state.phase === "play") {
    const legal = legalActions(state, state.turn).filter((a) => a.type !== "layDown");
    const leading = state.turn === bidder && state.trick.length === 0 && !state.callPending;
    const result = accepted(apply(state, state.turn, leading ? layDownLead(state, legal) : dice.pick(legal)));
    for (const e of result.events) {
      if (e.type === "trickWon") assert.equal(teamOf(e.seat), teamOf(bidder), "a certain lay-down loses no trick");
    }
    state = result.state;
  }
  assert.equal(state.result?.outcome, "made", "a certain lay-down makes the bid");
}

type Move = { readonly seat: Seat; readonly action: Action } | { readonly seat: "host"; readonly action: HostAction };

/** One step of the game; returns the move made. */
function step(state: GameState, dice: Dice): [GameState, Move] {
  if (state.phase === "handOver") {
    const action: HostAction = { type: "nextHand", seed: dice.seed() };
    const dealt = accepted(applyHost(state, action), "dealing the next hand");
    return [dealt.state, { seat: "host", action }];
  }
  for (const seat of SEATS) if (seat !== state.turn) assert.deepEqual(legalActions(state, seat), []);
  const legal = legalActions(state, state.turn);
  assert.ok(legal.length > 0, `seat ${state.turn} has no move in ${state.phase}`);
  checkLayDownSound(state, dice);
  // Pass half the time while bidding, so whole hands get thrown in; otherwise any legal move.
  const passing = state.phase === "bidding" && dice.below(2) === 0;
  const action: Action = passing ? { type: "pass" } : dice.pick(legal);
  const result = accepted(apply(state, state.turn, action), `legal ${actionKey(action)}`);
  checkHandEnd(state, result.events, result.state);
  checkDecided(result.events, result.state);
  checkEventTiles(result.events, result.state);
  for (const e of result.events) SEEN.add(e.type === "handEnded" ? e.result.outcome : e.type);
  return [result.state, { seat: state.turn, action }];
}

function replay(options: Options, first: Seed, moves: readonly Move[]): GameState {
  let state = newGame(T42, options, first).state;
  for (const move of moves) {
    const result = move.seat === "host" ? applyHost(state, move.action) : apply(state, move.seat, move.action);
    state = accepted(result, "a replayed move").state;
  }
  return state;
}

function playGame(seed: number): void {
  const dice = new Dice(seed);
  const options = seed === 0 ? DEFAULT_OPTIONS : randomOptions(dice);
  const first = dice.seed();
  let state = newGame(T42, options, first).state;
  const moves: Move[] = [];
  while (state.phase !== "gameOver") {
    assert.ok(moves.length < 20000, "the game ends");
    checkRefusals(state, dice);
    checkPadding(state, dice);
    let move: Move;
    [state, move] = step(state, dice);
    moves.push(move);
    checkTiles(state);
    checkViews(state);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state, "state survives JSON");
  }
  assert.deepEqual(replay(options, first, moves), state, "the same seeds and moves give the same game");
}

test(`${GAMES} random games keep every rule of the engine`, () => {
  for (let seed = 0; seed < GAMES; seed++) playGame(seed);
  const expected = ["thrownIn", "doubleCall", "laidDown", "made", "set", "nelloMade", "nelloCaught", "gameEnded"];
  assert.deepEqual(
    expected.filter((what) => !SEEN.has(what)),
    [],
    "the random games reached every kind of hand",
  );
});
