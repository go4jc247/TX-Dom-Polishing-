// The bots still choose every move they chose in a hundred recorded Texas 42 games (bot-moves.ts), and those games
// hold enough of every kind of decision for a change in how the bots bid, name contracts or play to show.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { DecisionKind, RecordedBotGame } from "./bot-moves.ts";
import { BOT_GAMES, BOT_MOVES_FILE, playBotGame } from "./bot-moves.ts";

const RECORDED = JSON.parse(readFileSync(BOT_MOVES_FILE, "utf8")) as readonly RecordedBotGame[];

/** The fewest of each kind of decision the corpus holds (about half of what it held when recorded). */
const LEAST: { readonly [K in DecisionKind]: number } = {
  "opening bid": 180,
  raise: 8,
  "mark bid": 6,
  pass: 2000,
  "pip contract": 150,
  "doubles contract": 4,
  "no-trump contract": 12,
  Nello: 6,
  call: 15,
  play: 5000,
  "lay-down": 50,
};

test("the bots choose every move they chose in a hundred recorded games, covering every kind of decision", () => {
  assert.equal(RECORDED.length, BOT_GAMES);
  const total = new Map<DecisionKind, number>();
  for (const [g, recorded] of RECORDED.entries()) {
    const game = playBotGame(g);
    assert.deepEqual(game.recorded, recorded, `game ${g}`);
    for (const [kind, n] of game.kinds) total.set(kind, (total.get(kind) ?? 0) + n);
  }
  for (const [kind, least] of Object.entries(LEAST)) {
    assert.ok((total.get(kind as DecisionKind) ?? 0) >= least, `at least ${least} of "${kind}"`);
  }
});
