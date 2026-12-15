// Your own rating (R-101): one per game, moved by each game you finish against the table's ratings, counted once.

import { test } from "node:test";
import assert from "node:assert/strict";
import { freshTournament } from "../../../src/client/ui/tourney.ts";
import { CHARACTERS } from "../../../src/engine/ai/characters.ts";
import { freshMyRating, myRank, myRatingFrom, rated, seatRating, START } from "../../../src/client/ui/my-rating.ts";

test("beating a stronger table gains more than beating a weaker one, and a loss costs", () => {
  const fresh = freshMyRating();
  const vs = (r: number, team: number): number =>
    rated(fresh, { game: "t42", me: 0, ratings: [START, r, START, r], outcome: { team } }, "k").ratings.t42.rating;
  assert.ok(vs(1700, 0) - START > vs(1300, 0) - START, "a win over a strong team counts more");
  assert.ok(vs(1500, 1) < START, "a loss costs");
  const won = rated(fresh, { game: "t42", me: 0, ratings: [START, 1500, START, 1500], outcome: { team: 0 } }, "k");
  assert.deepEqual([won.ratings.t42.won, won.ratings.t42.lost], [1, 0]);
});

test("in Texas Moon you play each other seat: ahead of both is a win, behind both a loss", () => {
  const fresh = freshMyRating();
  const ahead = rated(
    fresh,
    { game: "moon", me: 0, ratings: [START, 1500, 1500], outcome: { scores: [22, 10, 5] } },
    "a",
  );
  const behind = rated(
    fresh,
    { game: "moon", me: 0, ratings: [START, 1500, 1500], outcome: { scores: [3, 21, 9] } },
    "b",
  );
  assert.ok(ahead.ratings.moon.rating > START && behind.ratings.moon.rating < START);
  assert.equal(ahead.ratings.moon.won, 1);
  assert.equal(behind.ratings.moon.lost, 1);
});

test("a game is counted once however often its end is drawn, and the rating keeps across a reload", () => {
  const f = {
    game: "tn51" as const,
    me: 0 as const,
    ratings: [START, 1500, START, 1500, START, 1500],
    outcome: { team: 0 },
  };
  const once = rated(freshMyRating(), f, "ROOM:9:tn51");
  assert.equal(rated(once, f, "ROOM:9:tn51"), once);
  const back = myRatingFrom(JSON.stringify(once));
  assert.equal(back.ratings.tn51.rating, once.ratings.tn51.rating);
  assert.deepEqual(myRatingFrom("not json"), freshMyRating());
});

test("a bot seat is rated by its character's tournament rating, a person at the start; your rank among them", () => {
  const t = freshTournament();
  const i = CHARACTERS.findIndex((c) => c.id === "linda");
  t.moon.rating[i] = 1620;
  assert.equal(seatRating({ kind: "bot", character: "linda" }, "moon", t), 1620);
  assert.equal(seatRating({ kind: "human", name: "Ann", connected: true, covered: false }, "moon", t), START);
  const mine = freshMyRating();
  assert.equal(myRank(mine.ratings.moon, t, "moon"), null, "no rank before a finished game");
  assert.equal(myRank({ rating: 1600, won: 1, lost: 0, drawn: 0 }, t, "moon"), 2);
});
