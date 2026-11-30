// The table's note keeps clear of every cutout (your own holds the bid that won, R-027), the LEAD box and the seats'
// rows in every game on every screen. Where the table leaves it room it is clear of every tag too; on the smallest
// crosses it may lie over the top of your own tag, never more than half of it. Tennessee 51 on a 320-wide phone is too
// small for the hexagon (hex.test.ts), and is left out as there.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { GameId } from "../../../src/engine/games.ts";
import { boardOf } from "../../../src/client/ui/boards.ts";
import type { Box } from "../../../src/client/ui/layout/frame.ts";
import { layout, TAG_H, tagBox } from "../../../src/client/ui/layout/frame.ts";
import { noteBox } from "../../../src/client/ui/layout/note.ts";
import { boxCorners, near, rowShape } from "../../../src/client/ui/layout/polygons.ts";
import { overlap } from "./boxes.ts";
import { SCREENS } from "./phone.ts";

const GAMES: readonly GameId[] = ["t42", "tn51", "moon"];

/** How far down into `box` the note reaches from its top. */
function into(note: Box, box: Box): number {
  return overlap(note, box) ? note.y + note.h - box.y : 0;
}

test("the note lies clear of the cutouts, the LEAD box, the rows and the other seats' tags, at least 16px tall", () => {
  for (const game of GAMES) {
    for (const [w, h, insets] of SCREENS.filter(([sw]) => game !== "tn51" || sw !== 320)) {
      const g = layout(w, h, insets, boardOf(game));
      const label = `${game} ${w}x${h}`;
      const note = noteBox(g);
      assert.ok(note.h >= 16, `${label}: the note is only ${note.h}px tall`);
      for (const box of [...g.cutouts, ...g.tags.slice(1).map((t) => tagBox(t)), g.lead])
        assert.ok(!overlap(note, box), `${label}: the note covers ${JSON.stringify(box)}`);
      for (const row of g.rows)
        assert.ok(!near(boxCorners(note), rowShape(row, g.history.slots), 0), `${label}: the note covers a row`);
      const yours = tagBox(g.tags[0] ?? assert.fail(label));
      assert.ok(into(note, yours) <= TAG_H / 2, `${label}: the note covers ${into(note, yours)}px of your tag`);
    }
  }
});

test("the note lies clear of your tag where the table leaves it room: upright on bigger phones and on tablets", () => {
  for (const game of GAMES) {
    for (const [w, h, insets] of SCREENS.filter(([sw, sh]) => sw >= 375 && (sh > sw || sh >= 800))) {
      const g = layout(w, h, insets, boardOf(game));
      const yours = tagBox(g.tags[0] ?? assert.fail(game));
      assert.ok(!overlap(noteBox(g), yours), `${game} ${w}x${h}: the note covers your tag`);
    }
  }
});
