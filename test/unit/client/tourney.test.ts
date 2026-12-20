// The bot tournament's standings (R-099): a mini game's result rates its players, counts their bids and defences and
// goes into the log; a tie on marks is a draw; the games keep level; the next match favours whoever played least;
// and the standings survive being stored.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Result } from "../../../src/engine/ai/tournament.ts";
import { CHARACTERS } from "../../../src/engine/ai/characters.ts";
import {
  behind,
  boardOrder,
  freshTournament,
  logText,
  nextJob,
  playedGamesFrom,
  resetGames,
  resultsText,
  switchedGames,
  take,
  tierAverages,
  tournamentFrom,
} from "../../../src/client/ui/tourney.ts";

const pair = (marks: [number, number], i = 0): Result => ({
  kind: "pair",
  game: "tn51",
  i,
  who: [0, 1],
  marks,
  points: [100, 60],
  hands: [
    { side: 0, made: true, level: 36, special: "", pts: [40, 11], byChar: true },
    { side: 1, made: false, level: 34, special: "", pts: [30, 21], byChar: false },
  ],
  record: [],
});

test("a win moves the ratings, counts the character's own bid and the defence, and is logged", () => {
  const t = freshTournament();
  take(t, pair([2, 0]));
  const s = t.tn51;
  assert.equal(s.games, 1);
  assert.ok((s.rating[0] ?? 0) > 1500 && (s.rating[1] ?? 0) < 1500);
  assert.deepEqual([s.won[0], s.lost[1]], [1, 1]);
  assert.deepEqual([s.bids[0], s.made[0], s.bids[1]], [1, 1, 0], "a partner's bid counts for neither character");
  assert.deepEqual([s.defended[0], s.setThem[0], s.defended[1]], [1, 1, 1]);
  assert.match(s.log[0] ?? "", /^#0 Pip vs Lulu: marks 2-0.*Lulu's partner bid 34, set/);
});

test("level on marks is a draw, whatever the points", () => {
  const t = freshTournament();
  take(t, pair([1, 1]));
  assert.deepEqual([t.tn51.drawn[0], t.tn51.drawn[1]], [1, 1]);
  assert.equal(Math.round(t.tn51.rating[0] ?? 0), 1500);
});

test("the next mini game goes to the game furthest behind, and to the character who has played least", () => {
  const t = freshTournament();
  t.t42.games = 5;
  t.moon.games = 5;
  assert.equal(behind(t, []), "tn51");
  t.tn51.games = 4;
  assert.equal(
    behind(t, [
      { game: "tn51", i: 0, who: [0, 1] },
      { game: "tn51", i: 1, who: [2, 3] },
    ]),
    "t42",
  );
  t.tn51.played = CHARACTERS.map((_, c) => (c === 7 ? 0 : 3));
  const job = nextJob(t, "tn51", [], () => 0.5);
  assert.equal(job.who[0], 7);
  assert.equal(job.who.length, 2);
  assert.equal(nextJob(t, "moon", [], () => 0.5).who.length, 3);
});

test("the standings come back from storage; anything else starts them again", () => {
  const t = freshTournament();
  take(t, pair([2, 0]));
  assert.deepEqual(tournamentFrom(JSON.stringify(t)), t);
  assert.deepEqual(tournamentFrom("not json"), freshTournament());
  assert.deepEqual(tournamentFrom(null), freshTournament());
});

test("the results and the log read as text, and each tier has an average", () => {
  const t = freshTournament();
  take(t, pair([2, 0]));
  assert.match(resultsText(t), /^Tournament: Texas 42 0 mini games, Tennessee 51 1 mini games/);
  assert.match(resultsText(t), /Pip \(Learners\): .*Tennessee 51 15\d\d #1 1-0-0/);
  assert.match(logText(t), /== Tennessee 51: 1 mini games ==/);
  assert.equal(tierAverages(t.t42).length, 7);
});

test("only the games switched on are played; the last one left on stays on; the choice survives storage", () => {
  const t = freshTournament();
  t.tn51.games = 50;
  assert.equal(behind(t, [], ["tn51"]), "tn51", "Tennessee 51 alone, however far ahead");
  assert.equal(behind(t, [], ["t42", "tn51"]), "t42");
  assert.deepEqual(switchedGames(["t42", "tn51", "moon"], "t42", false), ["tn51", "moon"]);
  assert.deepEqual(switchedGames(["tn51"], "moon", true), ["tn51", "moon"]);
  assert.deepEqual(switchedGames(["tn51"], "tn51", false), ["tn51"]);
  assert.deepEqual(playedGamesFrom(JSON.stringify(["tn51"])), ["tn51"]);
  assert.deepEqual(playedGamesFrom(null), ["t42", "tn51", "moon"]);
  assert.deepEqual(playedGamesFrom("[]"), ["t42", "tn51", "moon"]);
  assert.deepEqual(playedGamesFrom("not json"), ["t42", "tn51", "moon"]);
});

test("a reset starts only the chosen games again; the leaderboard sorts by one game or by all three", () => {
  const t = freshTournament();
  take(t, pair([2, 0]));
  t.moon.games = 9;
  t.moon.rating[3] = 1700;
  const kept = resetGames(t, ["tn51"]);
  assert.equal(kept.tn51.games, 0);
  assert.equal(kept.moon.games, 9, "Texas Moon is kept");
  assert.equal(t.tn51.games, 1, "the standings given aren't changed");
  assert.equal(boardOrder(t, "tn51")[0], 0, "Pip won the Tennessee 51 game");
  assert.equal(boardOrder(t, "moon")[0], 3);
  assert.equal(boardOrder(t, null).length, CHARACTERS.length);
});
