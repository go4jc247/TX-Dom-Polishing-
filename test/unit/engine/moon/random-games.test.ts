// Random games of Texas Moon: every seat picks a random legal move until someone wins. After every move the engine's
// invariants must hold: the 22 tiles each once (hands, tricks and the widow), 7 tricks a hand, the widow seen by
// nobody but the bid winner until it is face up, no seat's view or event showing another seat's tiles, scores adding
// up, a shoot only ever the winning bid's, and the game ending at 21 with a tie playing on. A move not listed as legal
// is refused, and the same seeds and moves always give the same game.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Seed } from "../../../../src/engine/rng.ts";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import { atSeat, seatsOf } from "../../../../src/engine/seats.ts";
import { DOUBLE_SEVEN, MOON_SET } from "../../../../src/engine/tiles.ts";
import { applyMoon, applyMoonHost, newMoonGame } from "../../../../src/engine/moon/game.ts";
import { legalMoonActions } from "../../../../src/engine/moon/moves.ts";
import type { MoonAction, MoonEvent, MoonHandResult, MoonHostAction } from "../../../../src/engine/moon/state.ts";
import type { MoonState } from "../../../../src/engine/moon/state.ts";
import { GAME_POINTS, MOON_SEAT_RING } from "../../../../src/engine/moon/state.ts";
import { moonView } from "../../../../src/engine/moon/view.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import { games } from "../../scale.ts";
import { actionKey, Dice, EVERY_PIP_AND_TILE, SHARED_MOVES, tilesIn } from "../random-play.ts";
import { acceptedMoon, knownTo } from "./fixtures.ts";

const GAMES = games(40, 400);
const SEATS = seatsOf(MOON_SEAT_RING);

/** Every action anyone could send, legal or not: Moon's moves over the double-seven set, other games' and junk. */
const UNIVERSE: readonly unknown[] = [
  null,
  "pass",
  {},
  { type: "bogus" },
  { type: "bid" },
  { type: "bid", bid: { tricks: "5", shoot: false } },
  { type: "bid", bid: { shoot: true } },
  { type: "bid", bid: { points: 30, marks: 1, nello: false } },
  { type: "swap" },
  { type: "swap", tile: "88" },
  { type: "contract", contract: { kind: "nello", doublesOwnSuit: false } },
  { type: "keep" },
  ...SHARED_MOVES,
  ...EVERY_PIP_AND_TILE,
  ...DOUBLE_SEVEN.map((tile): MoonAction => ({ type: "swap", tile })),
  ...[1, 3, 4, 5, 6, 7, 8].flatMap((n) =>
    [false, true].map((shoot): MoonAction => ({ type: "bid", bid: { tricks: n, shoot } })),
  ),
];

function randomOptions(dice: Dice): Options {
  return {
    ...DEFAULT_OPTIONS,
    callForDouble: dice.below(2) === 0,
    doublesFollowMe: dice.pick(["on", "off", "bidderPicks"] as const),
  };
}

/** The 22 tiles, each once: in the hands, the tricks and the widow spot. */
function checkTiles(state: MoonState): void {
  const played = [...state.tricks.flatMap((t) => t.plays), ...state.trick].map((p) => p.tile);
  assert.deepEqual([...state.hands.flat(), ...played, state.widow].sort(), [...MOON_SET].sort(), "22 tiles, each once");
  assert.ok(state.tricks.length <= 7 && state.tricks.every((t) => t.plays.length === 3 && t.points === 1));
  if (state.phase === "play") assert.ok(state.widowShown, "the widow is face up before the first lead");
}

function checkViews(state: MoonState): void {
  for (const seat of SEATS) {
    const seen = moonView(state, seat);
    assert.ok(!("hands" in seen), "a view never carries the hands");
    const known = knownTo(state, seat);
    for (const tile of tilesIn(seen, new Set())) assert.ok(known.has(tile), `seat ${seat}'s view shows ${tile}`);
    const seesWidow = state.widowShown || (state.phase === "widow" && state.high?.seat === seat);
    assert.equal(seen.widow, seesWidow ? state.widow : null);
  }
}

/** Events show only what is on the table: played tiles and the face-up widow; a lay-down and a hand's end show hands. */
function checkEventTiles(events: readonly MoonEvent[], after: MoonState): void {
  const shown = new Set([...after.tricks.flatMap((t) => t.plays), ...after.trick].map((p) => p.tile));
  if (after.widowShown) shown.add(after.widow);
  for (const e of events) {
    if (e.type === "laidDown" || e.type === "handEnded") continue;
    for (const t of tilesIn(e, new Set())) assert.ok(shown.has(t), `${e.type} shows ${t}, which isn't on the table`);
  }
}

/** What each seat scores, worked out afresh from RULES-MOON.md 6.2. */
function expectedScores(result: MoonHandResult): PerSeat<number> {
  const { bid, bidder, tricks } = result;
  const taken = atSeat(tricks, bidder);
  if (bid.shoot) return tricks.map((t, seat) => (seat === bidder ? (taken === 7 ? 21 : -21) : t));
  const made = taken >= bid.tricks;
  return tricks.map((t, seat) => (seat === bidder ? (made ? bid.tricks : -bid.tricks) : t));
}

function checkHandEnd(before: MoonState, events: readonly MoonEvent[], after: MoonState): void {
  const ended = events.find((e) => e.type === "handEnded");
  if (ended?.type !== "handEnded") return;
  const { result } = ended;
  assert.equal(
    result.tricks.reduce((a, b) => a + b, 0),
    7,
    "all 7 tricks are taken",
  );
  if (result.laidDown === null) assert.equal(after.tricks.length, 7, "all 7 are played unless someone lays down");
  assert.deepEqual(
    result.tricks,
    SEATS.map(
      (s) => after.tricks.filter((t) => t.winner === s).length + (result.laidDown === s ? 7 - after.tricks.length : 0),
    ),
  );
  assert.deepEqual(result.bid, before.high?.bid, "the hand is played as the winning bid, shoot and all");
  assert.equal(result.bidder, before.high?.seat);
  assert.deepEqual(result.scored, expectedScores(result));
  assert.deepEqual(
    after.scores,
    SEATS.map((s) => atSeat(before.scores, s) + atSeat(result.scored, s)),
    "scores add up",
  );
  const top = Math.max(...after.scores);
  const leaders = SEATS.filter((s) => atSeat(after.scores, s) === top);
  if (after.phase === "gameOver") {
    assert.ok(top >= GAME_POINTS && leaders.length === 1, "the game ends with one top score of 21 or more");
    assert.equal(after.winner, leaders[0]);
  } else {
    assert.ok(top < GAME_POINTS || leaders.length > 1, "a game with a clear top score of 21 is over");
  }
}

/** A shoot is part of a bid: the high bid is always the last bid made, so a shoot outbid or never made isn't kept. */
function checkHigh(state: MoonState): void {
  const made = state.bids.filter((b) => b.bid !== null);
  assert.deepEqual(state.high, made.at(-1) ?? null);
}

function checkRefusal(state: MoonState, dice: Dice): void {
  const seat = dice.pick(SEATS);
  const action = dice.pick(UNIVERSE);
  const asked = actionKey(action);
  if (legalMoonActions(state, seat).some((a) => actionKey(a) === asked)) return;
  assert.equal(applyMoon(state, seat, action).ok, false, `${asked} by seat ${seat} should be refused`);
}

/** Any legal move, but passing half the time while bidding (so hands get thrown in) and laying down when offered. */
/**
 * A random seat's move. It bids the lowest bid, and seldom shoots: random play sets nearly every bid, and a
 * set bid costs the bidder its bid (RULES-MOON.md 6.2), so higher bids and more shoots would sink every score and the
 * game would never reach 21.
 */
function randomMove(state: MoonState, legal: readonly MoonAction[], dice: Dice): MoonAction {
  if (state.phase === "bidding") return randomBid(legal, dice);
  if (state.phase === "widow" && dice.below(3) === 0) return { type: "keep" };
  return legal.find((a) => a.type === "layDown") ?? dice.pick(legal);
}

function randomBid(legal: readonly MoonAction[], dice: Dice): MoonAction {
  const bids = legal.filter((a) => a.type === "bid");
  const shoot = bids.find((a) => a.bid.shoot);
  if (bids.length === 0 || dice.below(2) === 0) return { type: "pass" };
  if (shoot !== undefined && dice.below(50) === 0) return shoot;
  return bids.find((a) => !a.bid.shoot) ?? shoot ?? { type: "pass" };
}

type Move =
  | { readonly seat: Seat; readonly action: MoonAction }
  | { readonly seat: "host"; readonly action: MoonHostAction };

function step(state: MoonState, dice: Dice, seen: Set<string>): [MoonState, Move] {
  if (state.phase === "handOver") {
    const action: MoonHostAction = { type: "nextHand", seed: dice.seed() };
    return [acceptedMoon(applyMoonHost(state, action), "dealing").state, { seat: "host", action }];
  }
  const outOfTurn = SEATS.filter((s) => s !== state.turn && legalMoonActions(state, s).length > 0);
  for (const seat of outOfTurn) {
    const moves = legalMoonActions(state, seat);
    assert.ok(
      moves.length === 1 && moves[0]?.type === "layDown" && moves[0].claim?.kind === "sweep",
      "out of turn, only a lay-down (R-068), saying why",
    );
  }
  assert.ok(legalMoonActions(state, state.turn).length > 0, `seat ${state.turn} has no move in ${state.phase}`);
  // A seat that may lay down out of turn does, as the turn's seat does when it may.
  const seat = outOfTurn[0] ?? state.turn;
  const action = randomMove(state, legalMoonActions(state, seat), dice);
  const result = acceptedMoon(applyMoon(state, seat, action), `legal ${actionKey(action)}`);
  checkHandEnd(state, result.events, result.state);
  checkEventTiles(result.events, result.state);
  for (const e of result.events) seen.add(seenAs(e));
  if (seat !== state.turn) seen.add("laidDownOutOfTurn");
  return [result.state, { seat, action }];
}

/** What kind of thing an event shows, for proving the games reached every path. */
function seenAs(e: MoonEvent): string {
  if (e.type === "handEnded") return `${e.result.bid.shoot ? "shoot" : "bid"} ${e.result.made ? "made" : "failed"}`;
  if (e.type === "widowShown") return e.swapped ? "swapped" : "kept";
  return e.type;
}

function replay(options: Options, first: Seed, moves: readonly Move[]): MoonState {
  let state = newMoonGame(options, first).state;
  for (const move of moves) {
    const result = move.seat === "host" ? applyMoonHost(state, move.action) : applyMoon(state, move.seat, move.action);
    state = acceptedMoon(result, "a replayed move").state;
  }
  return state;
}

function playGame(seed: number, seen: Set<string>): void {
  const dice = new Dice(seed);
  const options = seed === 0 ? DEFAULT_OPTIONS : randomOptions(dice);
  const first = dice.seed();
  let state = newMoonGame(options, first).state;
  const moves: Move[] = [];
  while (state.phase !== "gameOver") {
    assert.ok(moves.length < 20000, "the game ends");
    checkRefusal(state, dice);
    let move: Move;
    [state, move] = step(state, dice, seen);
    moves.push(move);
    checkTiles(state);
    checkViews(state);
    checkHigh(state);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state, "state survives JSON");
  }
  assert.deepEqual(replay(options, first, moves), state, "the same seeds and moves give the same game");
}

test(`${GAMES} random Texas Moon games keep every rule of the engine`, () => {
  const seen = new Set<string>();
  for (let seed = 0; seed < GAMES; seed++) playGame(seed, seen);
  const expected = [
    "thrownIn",
    "swapped",
    "kept",
    "doubleCall",
    "laidDown",
    "laidDownOutOfTurn",
    "bid made",
    "bid failed",
    "shoot failed",
  ];
  assert.deepEqual(
    expected.filter((what) => !seen.has(what)),
    [],
    "the random games reached every kind of hand",
  );
});
