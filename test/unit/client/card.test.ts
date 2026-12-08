// Where the choice card goes while a lay-down's "Why?" is open (John, 2026-12-07): up over the trick history, so the
// tiles in play stay in sight; upright from the history's top down to a gap above the played-tile spots, sideways the
// side panel's history. On every screen there is such a room, inside the safe area and clear of every played tile.

import assert from "node:assert/strict";
import { test } from "node:test";
import { raisedRoom } from "../../../src/client/screens/card.ts";
import { inside, overlap } from "./boxes.ts";
import { SCREENS, T42_BOARD, TN51_BOARD } from "./phone.ts";
import { screensFor } from "./table-checks.ts";

test("a raised card's room is on the screen and clear of the tiles in play, on every screen (John)", () => {
  for (const { g, safe } of [...screensFor(T42_BOARD, SCREENS), ...screensFor(TN51_BOARD, SCREENS)]) {
    const label = `${g.w}x${g.h}`;
    const room = raisedRoom(g);
    if (room === null) throw new Error(`${label}: no room to raise the card into`);
    assert.ok(inside(room, safe), `${label}: the raised card leaves the safe area`);
    for (const spot of g.cutouts)
      assert.ok(!overlap(room, spot), `${label}: the raised card covers a played tile's spot`);
  }
});
