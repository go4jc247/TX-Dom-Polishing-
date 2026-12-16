// The tournament's board (John, 2026-12-15): every round laid out at one size with the rounds to come, names whole,
// the lines to the next round lit by results; what changed for the round's end; and the window's sums.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Bracket, Pending, Setup } from "../../../src/client/ui/bracket.ts";
import { newBracket, pending, record } from "../../../src/client/ui/bracket.ts";
import { CHARACTERS } from "../../../src/engine/ai/characters.ts";
import {
  BOX_W,
  MAX_SCALE,
  between,
  boardOf,
  changedRect,
  changesOf,
  clampView,
  fitScale,
  isQuiet,
  focusBox,
  startView,
  viewOn,
  wideView,
  zoomAt,
} from "../../../src/client/ui/bracket-board.ts";

const LINDA = CHARACTERS.findIndex((c) => c.id === "linda");

function stream(seed: number): () => number {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

const setup = (game: Setup["game"], size: number, partners: number[]): Setup => ({
  game,
  size,
  target: 3,
  partners,
  opponents: "mixed",
});

const make = (s: Setup): Bracket => newBracket(s, (c) => 1500 + c * 5, 1500, stream(7));

/** Every table of the earliest round still to play won by its first place, 3 to 1. */
function endRound(b: Bracket): Bracket {
  const open = pending(b);
  const round = Math.min(...open.map((p) => p.round));
  return open
    .filter((p: Pending) => p.round === round)
    .reduce((now, p) => {
      const who = now.rounds[p.round]?.tables[p.table]?.who ?? [];
      return record(now, p, { winner: who[0] ?? 0, scores: who.map((_, k) => (k === 0 ? 3 : 1)), bidsMade: [] });
    }, b);
}

test("a 16-team board draws every round to the Final, the rounds to come empty", () => {
  const board = boardOf(make(setup("t42", 16, [LINDA])));
  assert.deepEqual(
    board.columns.map((c) => c.name),
    ["Round of 16", "Quarterfinals", "Semifinals", "Final"],
  );
  assert.equal(board.boxes.length, 8 + 4 + 2 + 1);
  const later = board.boxes.filter((bx) => !bx.key.startsWith("0:"));
  assert.ok(later.every((bx) => bx.lines.every((l) => l.state === "open")));
  assert.ok(
    board.boxes.filter((bx) => bx.key.startsWith("0:")).every((bx) => bx.lines.every((l) => l.state === "even")),
  );
  assert.ok(board.wires.every((w) => !w.lit));
  assert.equal(board.boxes.filter((bx) => bx.next).length, 1);
});

test("a table with a result: the winner won, the loser greyed, its name on to the next round and its line lit", () => {
  const before = boardOf(make(setup("t42", 8, [LINDA])));
  const b = endRound(make(setup("t42", 8, [LINDA])));
  const board = boardOf(b);
  const first = board.boxes.find((bx) => bx.key === "0:0");
  assert.deepEqual(
    first?.lines.map((l) => [l.state, l.score]),
    [
      ["won", "3"],
      ["lost", "1"],
    ],
  );
  const semi = board.boxes.find((bx) => bx.key === "1:0");
  assert.equal(semi?.lines[0]?.name, first?.lines[0]?.name);
  assert.ok(board.wires.filter((w) => w.key.startsWith("1")).every((w) => w.lit));
  const changes = changesOf(before, board);
  assert.equal(changes.results.size, 8, "both lines of all four tables");
  assert.equal(changes.names.size, 4);
  assert.ok(changes.wires.size > 0);
});

test("nothing to play the first time a board is shown, nor when nothing changed", () => {
  const board = boardOf(make(setup("t42", 8, [LINDA])));
  assert.ok(isQuiet(changesOf(null, board)));
  assert.ok(isQuiet(changesOf(board, board)));
});

test("tables are wide enough for the longest name in the tournament", () => {
  const b = make(setup("tn51", 16, [LINDA, 0]));
  const board = boardOf(b);
  const longest = Math.max(...b.entrants.map((e) => e.name.length));
  assert.ok(board.boxes.every((bx) => bx.w >= BOX_W && bx.w >= longest * 9));
});

test("Texas Moon: the rotation's games, the standings, then a final table to come", () => {
  const board = boardOf(make(setup("moon", 9, [])));
  assert.deepEqual(
    board.columns.map((c) => c.name),
    ["Game 1", "Game 2", "Game 3", "Standings", "Final table"],
  );
  assert.equal(board.standings?.rows.length, 9);
  assert.ok(board.boxes.every((bx) => bx.lines.length === 3));
  assert.equal(board.wires.length, 0);
});

test("the window: no further out than the whole board, no further in than MAX_SCALE, the board kept in view", () => {
  const board = boardOf(make(setup("t42", 16, [LINDA])));
  const port = { w: 340, h: 500 };
  const fit = fitScale(board, port);
  assert.equal(clampView({ x: 0, y: 0, scale: 0.01 }, board, port).scale, fit);
  assert.equal(clampView({ x: 0, y: 0, scale: 9 }, board, port).scale, MAX_SCALE);
  const far = clampView({ x: 5000, y: -5000, scale: 1 }, board, port);
  assert.equal(far.x, 0);
  assert.equal(far.y, port.h - board.height);
  const zoomed = zoomAt({ x: -100, y: -50, scale: 1 }, 1.5, { x: 170, y: 250 }, board, port);
  assert.equal(zoomed.scale, 1.5);
  assert.equal((170 - zoomed.x) / zoomed.scale, (170 + 100) / 1, "the point under the fingers stays put");
});

test("the board opens with your next table in view", () => {
  const board = boardOf(make(setup("t42", 16, [LINDA])));
  const port = { w: 340, h: 500 };
  const v = startView(board, port);
  const mine = board.boxes.find((bx) => bx.next);
  assert.ok(mine !== undefined);
  const [left, top] = [mine.x * v.scale + v.x, mine.y * v.scale + v.y];
  assert.ok(left >= 0 && left + mine.w * v.scale <= port.w, "across");
  assert.ok(top >= 0 && top + mine.h * v.scale <= port.h, "down");
});

test("the camera: the whole tree, a round's end framed whole, and a glide that starts and ends where asked", () => {
  const before = boardOf(make(setup("t42", 16, [LINDA])));
  const board = boardOf(endRound(make(setup("t42", 16, [LINDA]))));
  const port = { w: 340, h: 500 };
  const wide = wideView(board, port);
  assert.ok(board.width * wide.scale <= port.w + 0.5 && board.height * wide.scale <= port.h + 0.5);
  const rect = changedRect(board, changesOf(before, board));
  assert.ok(rect !== null);
  const v = viewOn(rect, board, port);
  assert.ok(rect.x * v.scale + v.x >= -0.5 && (rect.x + rect.w) * v.scale + v.x <= port.w + 0.5, "every changed table");
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
  const start = between(wide, v, 0, port);
  const end = between(wide, v, 1, port);
  assert.ok(near(start.scale, wide.scale) && near(start.x, wide.x) && near(start.y, wide.y));
  assert.ok(near(end.scale, v.scale) && near(end.x, v.x) && near(end.y, v.y));
});

test("the camera settles on your next table, or when you're out on the tables still being played", () => {
  const b = make(setup("t42", 8, [LINDA]));
  assert.equal(focusBox(boardOf(b))?.next, true);
  // Every table won by its first place: you lose where you sit second.
  let now = b;
  while (now.champion === null && pending(now).some((p) => now.rounds[p.round]?.tables[p.table]?.who.includes(0)))
    now = endRound(now);
  const board = boardOf(now);
  const focus = focusBox(board);
  assert.ok(focus !== undefined);
  assert.ok(focus.next || focus.lines.every((l) => l.state === "even") || now.champion !== null);
});
