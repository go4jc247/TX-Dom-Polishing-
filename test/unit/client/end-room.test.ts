// R-051: the hand's end sits in the open middle clear of the other seats' hands, so the tiles left in them stay in view.

import assert from "node:assert/strict";
import { test } from "node:test";
import { boardOf } from "../../../src/client/ui/boards.ts";
import { GAP } from "../../../src/client/ui/layout/frame.ts";
import { bounds, clearOfRows, rowShape } from "../../../src/client/ui/layout/polygons.ts";
import { inside, overlap } from "./boxes.ts";
import { SCREENS } from "./phone.ts";
import { screensFor } from "./table-checks.ts";

for (const game of ["t42", "moon"] as const) {
  test(`${game}: the room for the hand's end is inside the open middle and clear of every other hand`, () => {
    const board = boardOf(game);
    for (const { g } of screensFor(board, SCREENS)) {
      const label = `${g.w}x${g.h}`;
      const room = clearOfRows(g.open, g.rows, board.tricks, GAP);
      assert.ok(inside(room, g.open), label);
      for (const row of g.rows.slice(1)) assert.ok(!overlap(room, bounds(rowShape(row, board.tricks))), label);
    }
  });
}

test("on a 390x844 phone the room is the middle between the side hands, wide and tall enough for the card", () => {
  const board = boardOf("t42");
  const screen = screensFor(board, [[390, 844, { top: 47, right: 0, bottom: 34, left: 0 }]]).at(0);
  if (screen === undefined) throw new Error("no screen");
  const { g } = screen;
  const room = clearOfRows(g.open, g.rows, board.tricks, GAP);
  assert.ok(room.w > 240 && room.w < g.open.w, `${room.w} wide`);
  assert.ok(room.h > 300, `${room.h} tall`);
});
