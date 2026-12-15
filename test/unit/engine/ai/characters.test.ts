// The bot characters (R-098): thirty in six tiers; The Professor plays exactly as the full bot; every character's moves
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

test("thirty characters in six tiers of five, each with a unique id", () => {
  assert.equal(CHARACTERS.length, 30);
  for (let tier = 0; tier < TIERS.length; tier++)
    assert.equal(CHARACTERS.filter((c) => c.tier === tier).length, 5, TIERS[tier]);
  assert.equal(new Set(CHARACTERS.map((c) => c.id)).size, 30);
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
