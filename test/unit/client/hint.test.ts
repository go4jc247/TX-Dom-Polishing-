// The menu's Hint (E2) through every view of real games: on your move it suggests exactly what the bot would play from
// your own view, always a move the view lists; off your move, or on an earlier frame, there is none.

import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import { SEATS } from "../../../src/engine/t42/table.ts";
import { view } from "../../../src/engine/t42/view.ts";
import { TN51 } from "../../../src/engine/tn51/ruleset.ts";
import type { Action } from "../../../src/engine/games.ts";
import { inlineThinker } from "../../../src/host/sources.ts";
import { askHint, canHint, moveKey } from "../../../src/client/ui/hint.ts";
import { contractMove } from "../../../src/client/ui/panels.ts";
import type { Table } from "../../../src/client/ui/table.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { randomGame } from "./games.ts";

/** The hint, thought through at once. */
function hintOf(table: Table | null, latest: boolean): Action | null {
  let hint: Action | null | undefined;
  askHint(table, latest, inlineThinker, (action) => {
    hint = action;
  });
  if (hint === undefined) throw new Error("the hint never came");
  return hint;
}

test("on your move the hint is the bot's move from your view; otherwise there is none", () => {
  let hints = 0;
  for (let n = 1; n <= 6; n += 1) {
    for (const move of randomGame(n)) {
      for (const seat of SEATS) {
        const own = view(move.after, seat);
        const table = fromView(own);
        assert.equal(hintOf(table, false), null, "an earlier frame gets no hint");
        assert.equal(canHint(table, false), false);
        const hint = hintOf(table, true);
        const yourMove = own.legal.some((a) => a.type !== "layDown");
        assert.equal(canHint(table, true), yourMove, "a hint on your move; not for a lay-down out of turn (R-068)");
        if (!yourMove) {
          assert.equal(hint, null);
          continue;
        }
        hints += 1;
        if (hint === null) throw new Error("no hint on your move");
        assert.deepEqual(hint, chooseAction(own));
        assert.ok(own.legal.some((a) => moveKey(a) === moveKey(hint)));
      }
    }
  }
  assert.ok(hints > 100, `only ${hints} hints`);
  assert.equal(hintOf(null, true), null, "no table, no hint");
});

test("in Tennessee 51 a hint for a Nello names its sit-out the way the card's buttons do", () => {
  let nellos = 0;
  for (let n = 1; n <= 16; n += 1) {
    for (const move of randomGame(n, TN51)) {
      if (move.after.phase !== "contract") continue;
      const table = fromView(view(move.after, move.after.turn));
      const hint = hintOf(table, true);
      if (hint?.type !== "contract" || hint.contract.kind !== "nello") continue;
      nellos += 1;
      const out = "opponentOut" in hint ? hint.opponentOut : undefined;
      assert.notEqual(out, undefined);
      assert.equal(moveKey(hint), moveKey(contractMove(hint.contract, out ?? null)));
    }
  }
  assert.ok(nellos > 0, "no bot chose a Nello");
});
