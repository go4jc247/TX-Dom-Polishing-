// Texas Moon's best-of matches (John, 2026-12-11): offered after a game, which counts as the first; started once every
// player agrees (bots always do); counted game by game; and once won, carried on as the best of five, seven and so on.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Series } from "../../../src/host/series.ts";
import { afterGame, agreed, allAgreed, bestOf, nextTarget, seriesWinner } from "../../../src/host/series.ts";
import { seriesCard } from "../../../src/client/ui/series-words.ts";
import type { Client, Table } from "./harness.ts";
import { Client as NewClient, joiner, playToEnd, restarted, table } from "./harness.ts";

test("a best-of takes a majority of its games; the next one offered is the best of 3, then one more game once won", () => {
  assert.equal(bestOf(2), 3);
  assert.equal(bestOf(3), 5);
  assert.equal(nextTarget(null), 2);
  const on: Series = { target: 2, wins: [1, 0, 0] };
  assert.equal(nextTarget(on), null, "nothing is offered while a match is being played");
  assert.equal(seriesWinner(on), null);
  const won = afterGame(on, 0);
  assert.deepEqual(won, { target: 2, wins: [2, 0, 0] });
  assert.equal(seriesWinner(won), 0);
  assert.equal(nextTarget(won), 3);
  assert.deepEqual(afterGame(won, 1), won, "a won match counts no more games");
  assert.deepEqual(afterGame(on, null), on, "a tied game counts for nobody");
  assert.equal(afterGame(null, 1), null);
});

test("an agreed offer starts a match counting the game just played, or carries a won one on with its wins", () => {
  assert.deepEqual(agreed(null, { target: 2, agreed: [0] }, 3, 2), { target: 2, wins: [0, 0, 1] });
  assert.deepEqual(agreed({ target: 2, wins: [2, 1, 0] }, { target: 3, agreed: [0] }, 3, 0), {
    target: 3,
    wins: [2, 1, 0],
  });
  assert.ok(allAgreed({ target: 2, agreed: [0, 2] }, [0, 2]));
  assert.ok(!allAgreed({ target: 2, agreed: [0] }, [0, 2]));
});

function moonRoom(t: Table, names: readonly string[]): Client[] {
  const [first, ...rest] = names;
  const ann = new NewClient(t.rooms);
  ann.say({ t: "create", game: "moon", name: first ?? "Ann", options: {} });
  return [ann, ...rest.map((name) => joiner(t, ann.room.code, name))];
}

test("two players and a bot: the best of 3 starts once both agree, counts each game, and goes on as the best of 5", () => {
  const t = table();
  const players = moonRoom(t, ["Ann", "Bo"]);
  const [ann, bo] = players as [Client, Client];
  ann.say({ t: "start" });
  playToEnd(t, players);
  ann.say({ t: "bestOf" });
  assert.deepEqual(bo.room.offer, { target: 2, agreed: [0] });
  assert.equal(bo.room.series, null, "nothing starts until everyone agrees");
  assert.deepEqual(seriesCard(bo.room, 1)?.offer, "Agree");
  bo.say({ t: "bestOf" });
  const started = ann.room.series;
  assert.ok(started !== null && started.target === 2 && ann.room.offer === null);
  assert.equal(
    started.wins.reduce((a, b) => a + b, 0),
    1,
    "the game just played is the first",
  );
  for (let games = 1; seriesWinner(ann.room.series) === null; games++) {
    assert.ok(games < 10, "the match should end");
    assert.equal(seriesCard(ann.room, 0)?.nextGame, true);
    ann.say({ t: "bestOf" });
    assert.equal(ann.last("error").reason, "wrongPhase", "no offer while a match is being played");
    ann.say({ t: "start" });
    playToEnd(t, players);
  }
  const won = ann.room.series;
  assert.ok(won !== null && won.wins.includes(2));
  bo.say({ t: "bestOf" });
  assert.deepEqual(ann.room.offer, { target: 3, agreed: [1] });
  ann.say({ t: "noBestOf" });
  assert.equal(bo.room.offer, null, "anyone may turn it down");
  bo.say({ t: "bestOf" });
  ann.say({ t: "bestOf" });
  assert.deepEqual(ann.room.series, { target: 3, wins: won.wins }, "the best of 5 keeps the games already won");
});

test("alone with bots, the best of 3 starts at once; a new game after a won match is a single game again", () => {
  const t = table();
  const [ann] = moonRoom(t, ["Ann"]) as [Client];
  ann.say({ t: "start" });
  playToEnd(t, [ann]);
  ann.say({ t: "bestOf" });
  assert.equal(ann.room.series?.target, 2);
  while (seriesWinner(ann.room.series) === null) {
    ann.say({ t: "start" });
    playToEnd(t, [ann]);
  }
  const after = restarted(t);
  const back = new NewClient(after.rooms);
  back.say({ t: "resume", code: ann.room.code, token: ann.token, after: null });
  assert.deepEqual(back.room.series, ann.room.series, "the match is saved with the room");
  ann.say({ t: "start" });
  assert.equal(ann.room.series, null);
});

test("other games have no best-of matches", () => {
  const t = table();
  const ann = new NewClient(t.rooms);
  ann.say({ t: "create", game: "t42", name: "Ann", options: {} });
  ann.say({ t: "start" });
  playToEnd(t, [ann]);
  ann.say({ t: "bestOf" });
  assert.equal(ann.last("error").reason, "wrongPhase");
  assert.equal(seriesCard(ann.room, 0), null);
});
