// A tournament you play in (R-103): the knockout bracket with byes, Texas Moon's rotation and its tiebreakers, and
// the rounds drawn as each ends, to a champion.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Bracket, Pending, Setup } from "../../../src/client/ui/bracket.ts";
import { CHARACTERS } from "../../../src/engine/ai/characters.ts";

const LINDA = CHARACTERS.findIndex((c) => c.id === "linda");
import {
  BYE,
  botTablesReady,
  bracketFrom,
  newBracket,
  pending,
  record,
  ROTATION_GAMES,
  seatsAt,
  standings,
  YOU,
  yourNext,
} from "../../../src/client/ui/bracket.ts";

/** A fixed stream of numbers in [0, 1), so a tournament is drawn the same every run. */
function stream(seed: number): () => number {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

const setup = (game: Setup["game"], size: number, partners: number[] = []): Setup => ({
  game,
  size,
  target: 7,
  partners,
  opponents: "mixed",
});

const make = (s: Setup): Bracket => newBracket(s, (c) => 1500 + c * 5, 1500, stream(3));

/** Plays every table still to play, the first entrant (or `pick`'s) winning each. */
function playAll(b: Bracket, pick: (who: readonly number[]) => number = (who) => who[0] ?? 0): Bracket {
  let now = b;
  for (let guard = 0; guard < 100 && now.champion === null; guard++) {
    const [at] = pending(now);
    if (at === undefined) break;
    now = record(now, at, resultFor(now, at, pick));
  }
  return now;
}

function resultFor(b: Bracket, at: Pending, pick: (who: readonly number[]) => number) {
  const who = b.rounds[at.round]?.tables[at.table]?.who ?? [];
  const winner = pick(who);
  return { winner, scores: who.map((e) => (e === winner ? 21 : 5)), bidsMade: who.map(() => 1) };
}

test("a Texas 42 bracket of 8: you and your partner, quarterfinals, semifinals, final, a champion", () => {
  const b = make(setup("t42", 8, [LINDA]));
  assert.deepEqual(b.entrants[0]?.members, [YOU, LINDA]);
  assert.equal(b.entrants[0]?.name, "You & Linda");
  assert.equal(b.rounds[0]?.name, "Quarterfinals");
  assert.equal(b.rounds[0]?.tables.length, 4);
  const mine = yourNext(b);
  assert.ok(mine !== null);
  assert.deepEqual(
    seatsAt(b, mine)
      .slice(0, 4)
      .filter((_, s) => s % 2 === 0),
    [YOU, LINDA],
    "your team at the even seats",
  );
  const done = playAll(b, (who) => (who.includes(0) ? 0 : (who[0] ?? 0)));
  assert.deepEqual(
    done.rounds.map((r) => r.name),
    ["Quarterfinals", "Semifinals", "Final"],
  );
  assert.equal(done.champion, 0);
});

test("a lineup of 6 gives the top two seeds a pass through round one", () => {
  const b = make(setup("tn51", 6, [12, 13]));
  const first = b.rounds[0];
  assert.equal(first?.tables.length, 4);
  const byes = first?.tables.filter((t) => t.who.includes(BYE)) ?? [];
  assert.equal(byes.length, 2);
  for (const t of byes) assert.ok(t.result !== null, "a bye is passed at once");
  assert.equal(pending(b).length, 2);
  assert.equal(playAll(b).rounds.at(-1)?.name, "Final");
});

/** Each pair of players at the same table, as "x-y" with x < y. */
const pairsAt = (who: readonly number[]): string[] =>
  who.flatMap((x) => who.filter((y) => x < y).map((y) => `${x}-${y}`));

test("Texas Moon's rotation: three set games, everyone at one table each game, no two players meeting twice", () => {
  const b = make(setup("moon", 9));
  const rotation = b.rounds.filter((r) => r.kind === "rotation");
  assert.equal(rotation.length, ROTATION_GAMES);
  for (const round of rotation)
    assert.deepEqual(
      round.tables.flatMap((t) => t.who).sort((x, y) => x - y),
      [0, 1, 2, 3, 4, 5, 6, 7, 8],
    );
  const pairs = rotation.flatMap((r) => r.tables.flatMap((t) => pairsAt(t.who)));
  assert.equal(new Set(pairs).size, pairs.length, "no two players meet twice");
  assert.equal(pending(b).length, 9, "all three games are set before the first is played");
});

/** Whoever of 0, 1 and 2 sits at the table wins it, in that order; else its first player. */
const favourite = (who: readonly number[]): number => [0, 1, 2].find((e) => who.includes(e)) ?? who[0] ?? 0;

test("Texas Moon's standings go by games won, then bids made, then points; the top three play the final table", () => {
  let b = make(setup("moon", 9));
  for (const at of pending(b)) {
    const who = b.rounds[at.round]?.tables[at.table]?.who ?? [];
    const winner = favourite(who);
    // Player 3 scores the most points, player 4 makes the most bids, but neither wins a game.
    const scores = who.map((e) => (e === winner ? 21 : e === 3 ? 20 : 2));
    const bidsMade = who.map((e) => (e === 4 ? 5 : 1));
    b = record(b, at, { winner, scores, bidsMade });
  }
  checkOrder(b);

  checkFinal(b);
});

/** Most games won first; on equal wins, player 4's bids made before player 3's points. */
function checkOrder(b: Bracket): void {
  const rows = standings(b);
  const place = (e: number): number => rows.findIndex((r) => r.entrant === e);
  assert.equal(rows[0]?.entrant, 0, "most games won first");
  if (rows[place(3)]?.won === rows[place(4)]?.won) assert.ok(place(4) < place(3), "bids made before points");
}

/** The top three at a final table, you first, you the champion. */
function checkFinal(b: Bracket): void {
  const final = b.rounds.at(-1);
  assert.equal(final?.name, "Final table");
  assert.equal(final?.tables[0]?.who.length, 3);
  assert.equal(final?.tables[0]?.who[0], 0, "you sit first at your table");
  assert.equal(playAll(b).champion, 0);
}

test("eighteen Texas Moon players: the top nine to three knockout tables, then a final table", () => {
  const done = playAll(make(setup("moon", 18)));
  assert.deepEqual(
    done.rounds.map((r) => r.name),
    ["Game 1", "Game 2", "Game 3", "Knockout tables", "Final table"],
  );
  assert.equal(done.rounds[3]?.tables.length, 3);
  assert.ok(done.champion !== null);
});

test("a kept tournament reads back; anything else is none", () => {
  const b = make(setup("t42", 4, [12]));
  assert.deepEqual(bracketFrom(JSON.stringify(b)), b);
  assert.equal(bracketFrom("nope"), null);
  assert.equal(bracketFrom(null), null);
});

test("the bots' tables wait until your table is played, then go on; once you're out, all of them go", () => {
  const b = make(setup("t42", 8, [LINDA]));
  assert.deepEqual(botTablesReady(b), [], "round one waits for your table");
  const mine = yourNext(b);
  assert.ok(mine !== null);
  const won = record(b, mine, { winner: 0, scores: [7, 3], bidsMade: [] });
  assert.equal(botTablesReady(won).length, 3, "your table played: the other three of round one go");
  const lost = record(b, mine, { winner: b.rounds[0]?.tables[mine.table]?.who[1] ?? 1, scores: [3, 7], bidsMade: [] });
  assert.equal(yourNext(lost), null);
  assert.equal(botTablesReady(lost).length, 3, "you're out: they all go");
  const moon = make(setup("moon", 9, []));
  assert.deepEqual(botTablesReady(moon), [], "Texas Moon's rotation waits for your first game too");
});
