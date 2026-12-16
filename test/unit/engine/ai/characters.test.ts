// The bot characters (R-098, R-100): thirty-five in seven tiers; The Professor plays exactly as the full bot; every character's moves
// are legal and the same for the same view; and the low skills show: face-value bidding, no special bids, slips.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat } from "../../../../src/engine/seats.ts";
import { seatsOf } from "../../../../src/engine/seats.ts";
import type { Action as AnyAction, SeatView as AnyView } from "../../../../src/engine/games.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { FULL } from "../../../../src/engine/ai/character.ts";
import { CHARACTERS, characterOf, DEFAULT_CHARACTER, TIERS } from "../../../../src/engine/ai/characters.ts";
import { faceValue } from "../../../../src/engine/ai/character-moves.ts";
import { chanceOf, choicesOf, outlookOf, partnerSaid } from "../../../../src/engine/ai/auction.ts";
import { maskOf } from "../../../../src/engine/ai/hand-features.ts";
import { T42_CHANCES } from "../../../../src/engine/ai/t42/chance-model.ts";
import { newGame } from "../../../../src/engine/t42/game.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import type { SeatView } from "../../../../src/engine/t42/view.ts";
import { view as t42View } from "../../../../src/engine/t42/view.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { MOON_SET } from "../../../../src/engine/tiles.ts";
import { applyMoon, newMoonGame } from "../../../../src/engine/moon/game.ts";
import type { MoonView } from "../../../../src/engine/moon/view.ts";
import { moonView } from "../../../../src/engine/moon/view.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import { TN51 } from "../../../../src/engine/tn51/ruleset.ts";
import { MOON_SEAT_RING } from "../../../../src/engine/moon/state.ts";
import type { Chooser } from "../t42/fixtures.ts";
import { playGame } from "../t42/fixtures.ts";
import type { MoonChooser } from "../moon/fixtures.ts";
import { playMoonGame } from "../moon/fixtures.ts";

const SHORT_GAME = { ...DEFAULT_OPTIONS, marksToWin: 2 };
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** A character's chooser, checked at each move: legal, and the same move for the same view. */
function checked(id: string, seen: AnyAction[][]): (view: AnyView) => AnyAction | null {
  return (view) => {
    const action = chooseAction(view, id);
    assert.ok(
      view.legal.some((m) => same(m, action)),
      `${id}'s move is a legal one`,
    );
    assert.deepEqual(chooseAction(view, id), action, `${id} makes the same move for the same view`);
    seen.push([action as AnyAction, chooseAction(view) as AnyAction]);
    return action;
  };
}

test("thirty-five characters in seven tiers of five, the Learners first, each with a unique id", () => {
  assert.equal(CHARACTERS.length, 35);
  assert.equal(TIERS[0], "Learners");
  for (let tier = 0; tier < TIERS.length; tier++)
    assert.equal(CHARACTERS.filter((c) => c.tier === tier).length, 5, TIERS[tier] ?? "");
  assert.equal(new Set(CHARACTERS.map((c) => c.id)).size, 35);
});

/** A Texas Moon game's next bidder after a bid of `high` (none: the opening bid), holding `hand` (empty: as dealt). */
function moonSpot(hand: readonly Tile[], high: number | null, seed = 4): MoonView {
  let state = newMoonGame(DEFAULT_OPTIONS, [seed, 1, 2, 3]).state;
  if (high !== null) {
    const r = applyMoon(state, state.turn, { type: "bid", bid: { tricks: high, shoot: false } });
    assert.ok(r.ok);
    state = r.state;
  }
  const seat = state.turn;
  const others = MOON_SET.filter((t) => !hand.includes(t));
  if (hand.length === 0) return moonView(state, seat);
  const hands = state.hands.map((h, s) => (s === seat ? [...hand] : others.splice(0, h.length)));
  return moonView({ ...state, hands }, seat);
}

test("a weak bot bids up to its own number; past it, it goes over now and then by its Nerve (John: Newcomers bid 6 and 7)", () => {
  // Longest suit 3 and three doubles: face value 6, a bid of 4 by the look of it.
  const hand: Tile[] = ["66", "65", "64", "11", "22", "43", "21"];
  assert.deepEqual(chooseAction(moonSpot(hand, null), "tilly-mae"), {
    type: "bid",
    bid: { tricks: 4, shoot: false },
  });
  // Over a 5, hands that by their look want a 4 (face value 6): most pass, now and then one bids 6.
  let over = 0;
  let deals = 0;
  for (let seed = 1; deals < 120; seed++) {
    const view = moonSpot([], 5, seed);
    if (faceValue(view.hand) !== 6) continue;
    deals++;
    const move = chooseAction(view, "tilly-mae");
    if (move?.type === "bid") {
      over++;
      assert.deepEqual(move.bid, { tricks: 6, shoot: false }, "one step over the 5");
    } else assert.deepEqual(move, { type: "pass" });
  }
  // Tilly Mae's Texas Moon Nerve is 7: over about one time in four.
  assert.ok(over > deals / 8 && over < deals / 2.5, `went over ${over} times in ${deals}`);
});

/** The opening bidder's view of a Texas 42 deal, holding `hand` (empty: as dealt), the rest dealt in order. */
function t42Opening(hand: readonly Tile[], seed = 1): SeatView {
  const state = newGame(T42, DEFAULT_OPTIONS, [seed, 1, 2, 3]).state;
  if (hand.length === 0) return t42View(state, state.turn);
  const others = T42.tiles.filter((t) => !hand.includes(t));
  const hands = state.hands.map((h, s) => (s === state.turn ? [...hand] : others.splice(0, h.length)));
  return t42View({ ...state, hands }, state.turn);
}

/** The points of a plain bid move; null for a pass or anything else. */
const pointsOf = (move: AnyAction | null): number | null =>
  move?.type === "bid" && "points" in move.bid && move.bid.marks === 1 && !move.bid.nello ? move.bid.points : null;

/** The full bot's chance of making a plain bid of `points` with `view`'s hand. */
const chanceAt = (view: SeatView, points: number): number =>
  chanceOf(outlookOf(T42_CHANCES, maskOf(view.hand), choicesOf(view), partnerSaid(view), true), {
    points,
    marks: 1,
    nello: false,
  });

test("a bold bot doesn't bid 34 on a hand the full bot bids 30 on (R-107, John's game log)", () => {
  // The full bot's own reckoning: 30 makes about half the time, 32 a third, 34 under a quarter.
  const view = t42Opening(["65", "61", "51", "43", "33", "31", "22"]);
  assert.equal(pointsOf(chooseAction(view)), 30);
  assert.ok(chanceAt(view, 34) < 0.3);
  // Tex has Nerve 9 in Texas 42: he jumped two steps to 34 every time.
  assert.equal(pointsOf(chooseAction(view, "tex")), 30);
});

/** Over many opening hands the full bot bids, how far `id` bids past it: each raise with its chance. */
function raisesOver(id: string, deals: number): { bids: number; raises: { step: number; chance: number }[] } {
  const raises: { step: number; chance: number }[] = [];
  let bids = 0;
  for (let seed = 1; seed <= deals; seed++) {
    const view = t42Opening([], seed);
    const full = pointsOf(chooseAction(view));
    if (full === null) continue;
    bids++;
    const own = pointsOf(chooseAction(view, id));
    if (own !== null && own > full) raises.push({ step: own - full, chance: chanceAt(view, own) });
  }
  return { bids, raises };
}

test("a bold bot still takes a logical one-step stretch now and then, never always (R-107)", () => {
  // Big Jim: Bid 10, Nerve 8 in Texas 42.
  const { bids, raises } = raisesOver("big-jim", 150);
  assert.ok(raises.length > 0, "some logical stretches");
  assert.ok(raises.length < bids / 4, `stretched ${raises.length} times in ${bids}`);
  for (const r of raises)
    assert.ok(r.chance >= 0.5, `a stretch the full bot gives at least an even chance: ${r.chance}`);
});

test("even the boldest bot goes at most one step (2 points) past the full bot's bid (R-107)", () => {
  // Tex (Nerve 9) used to jump two steps every time; a raise now is one step at most.
  const { raises } = raisesOver("tex", 150);
  assert.ok(raises.length > 0);
  for (const r of raises) assert.equal(r.step, 2, "one step over");
});

test("a Newcomer bids on a hand's look only with a fair chance, now and then a risky one: no bidding every hand", () => {
  // John's bot tournament (2026-12-16): Hank Jr. (Newcomer, Nerve 10) bid 1028 times in Texas 42 and made 39%.
  let bids = 0;
  let poor = 0;
  const deals = 300;
  for (let seed = 1; seed <= deals; seed++) {
    const view = t42Opening([], seed);
    const own = pointsOf(chooseAction(view, "hank-jr"));
    if (own === null) continue;
    bids++;
    if (chanceAt(view, own) < 1 / 3) poor++;
  }
  assert.ok(bids < deals * 0.55, `bid ${bids} of ${deals} openings`);
  assert.ok(poor < bids / 6, `${poor} of ${bids} bids with a poor chance`);
});

test("a Learner bids about one Texas Moon hand in ten, and only a strong one (R-100)", () => {
  let bids = 0;
  const deals = 300;
  for (let seed = 1; seed <= deals; seed++) {
    const state = newMoonGame(DEFAULT_OPTIONS, [seed, 9, 9, 9]).state;
    const view = moonView(state, state.turn);
    const move = chooseAction(view, "pip");
    if (move?.type === "bid") {
      bids++;
      assert.ok(faceValue(view.hand) >= 7, `a strong hand: ${view.hand.join(" ")}`);
    }
  }
  assert.ok(bids > deals * 0.05 && bids < deals * 0.2, `bid ${bids} of ${deals}`);
});

test("The Professor is the full bot in every game, and an unknown id plays as The Professor", () => {
  const professor = characterOf(DEFAULT_CHARACTER);
  assert.equal(professor.name, "The Professor");
  for (const game of ["t42", "tn51", "moon"] as const) assert.deepEqual(professor.skills[game], FULL);
  assert.equal(characterOf("nobody-yet").id, DEFAULT_CHARACTER);
  assert.equal(characterOf(null).id, DEFAULT_CHARACTER);
});

test("in Tennessee 51 The Professor moves exactly as the bot with no character, and the weak characters' moves are legal", () => {
  const pros: AnyAction[][] = [];
  const weak: AnyAction[][] = [];
  const seats = seatsOf(TN51.seatRing);
  const players: PerSeat<Chooser> = seats.map((s) =>
    s % 2 === 0
      ? (checked(DEFAULT_CHARACTER, pros) as Chooser)
      : (checked(["hank-jr", "tilly-mae", "bo"][s % 3] ?? "bo", weak) as Chooser),
  );
  for (let seed = 1; seed <= 2; seed++) assert.notEqual(playGame(TN51, seed, players, SHORT_GAME).state.winner, null);
  assert.ok(pros.length > 50);
  for (const [as, plain] of pros) assert.deepEqual(as, plain, "The Professor's move is the full bot's");
  assert.ok(
    weak.some(([as, plain]) => !same(as, plain)),
    "the newcomers don't always move as the full bot",
  );
});

test("in Texas Moon every character's moves are legal and repeatable", () => {
  const seen: AnyAction[][] = [];
  const ids = ["miss-pearl", "cousin-ray", "rusty"];
  const players: PerSeat<MoonChooser> = seatsOf(MOON_SEAT_RING).map(
    (s) => checked(ids[s] ?? DEFAULT_CHARACTER, seen) as MoonChooser,
  );
  assert.notEqual(playMoonGame(3, players).state.winner, null);
  assert.ok(seen.length > 20);
});

test("a hand's face value is its longest suit and its doubles", () => {
  assert.equal(faceValue(["66", "65", "64", "11", "30", "20"]), 3 + 2);
  assert.equal(faceValue(["10", "32", "54"]), 1);
});
