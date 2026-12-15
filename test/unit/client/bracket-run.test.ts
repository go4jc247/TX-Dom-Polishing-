// The tournament kept on the device (R-103): your table started as a game with its bots, its end recorded into the
// bracket, and the bracket read back after a reload.

import { test } from "node:test";
import assert from "node:assert/strict";
import { BracketRun } from "../../../src/client/bracket-run.ts";
import { TourneyRun } from "../../../src/client/tourney-run.ts";
import type { KeyValue } from "../../../src/client/net/local-store.ts";
import { GAMES } from "../../../src/engine/games.ts";
import type { GameState } from "../../../src/engine/games.ts";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";

function memory(): KeyValue {
  const kept = new Map<string, string>();
  return {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => void kept.set(k, v),
    removeItem: (k) => void kept.delete(k),
  };
}

/** A Texas 42 game to 3 marks played to its end by bots. */
function finishedGame(): GameState {
  const rules = GAMES.t42;
  let state = rules.newGame({ ...DEFAULT_OPTIONS, marksToWin: 3 }, [4, 4, 4, 4]).state;
  for (let n = 0; state.phase !== "gameOver" && n < 5000; n++) {
    const r =
      state.phase === "handOver"
        ? rules.applyHost(state, { type: "nextHand", seed: [4, n, 4, 4] })
        : rules.apply(state, state.turn, chooseAction(rules.view(state, state.turn)));
    assert.ok(r.ok);
    state = r.state;
  }
  return state;
}

test("your table starts with its bots, its end goes into the bracket once, and the bracket keeps", () => {
  const storage = memory();
  const tourney = new TourneyRun(storage, () => null, 2);
  const run = new BracketRun(storage, tourney);
  run.start({ game: "t42", size: 4, target: 3, partners: [12], opponents: "mixed" });
  const table = run.playYours();
  assert.ok(table !== null);
  assert.equal(table.bots[0], null, "you sit at seat 0");
  assert.equal(table.bots.filter((b) => b !== null).length, 3);
  assert.equal(table.target, 3);
  const end = finishedGame();
  const view = GAMES.t42.view(end, 0);
  assert.equal(run.seen(view, "ROOM", []), true);
  assert.equal(run.seen(view, "ROOM", []), false, "counted once");
  const first = run.bracket?.rounds[0]?.tables.find((t) => t.who.includes(0));
  assert.ok(first?.result !== null && first?.result !== undefined);
  const back = new BracketRun(storage, tourney);
  assert.deepEqual(back.bracket, run.bracket);
  back.quit();
  assert.equal(new BracketRun(storage, tourney).bracket, null);
});

test("the first room seen after Play is your table's; a game in another room isn't", () => {
  const storage = memory();
  const run = new BracketRun(storage, new TourneyRun(storage, () => null, 2));
  run.start({ game: "t42", size: 4, target: 3, partners: [12], opponents: "mixed" });
  run.playYours();
  const fresh = GAMES.t42.newGame({ ...DEFAULT_OPTIONS, marksToWin: 3 }, [1, 1, 1, 1]).state;
  assert.equal(run.seen(GAMES.t42.view(fresh, 0), "MINE", []), false, "under way");
  const over = GAMES.t42.view(finishedGame(), 0);
  assert.equal(run.seen(over, "OTHER", []), false);
  assert.equal(run.seen(over, "MINE", []), true);
});
