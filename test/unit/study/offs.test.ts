// The off check (John, 2026-12-10): with trump control the bidder pulls trumps, keeps the last, and at its first off
// lead reading the table is set against a random off and the best one.

import assert from "node:assert/strict";
import { test } from "node:test";
import { deepHand } from "../../../src/study/deep.ts";
import type { OffTally } from "../../../src/study/offs.ts";
import { addOffs, fromOffsCsv, NO_OFFS, offsCsv, offsSummary, playOffs } from "../../../src/study/offs.ts";
import type { GameState } from "../../../src/engine/t42/state.ts";
import type { Tile } from "../../../src/engine/tiles.ts";
import { hasControl, topBeater } from "../../../src/study/offs-read.ts";

const SIXES = { kind: "pip", pip: 6 } as const;

test("trump control is the trump double and two more trumps", () => {
  assert.ok(hasControl(["66", "76", "65", "40", "73", "75"], SIXES));
  assert.ok(!hasControl(["76", "65", "64", "40", "73", "75"], SIXES), "no double");
  assert.ok(!hasControl(["66", "76", "40", "73", "75", "11"], SIXES), "only two trumps");
  assert.ok(!hasControl(["66", "76", "65"], { kind: "noTrump" }));
});

/** The first hand with off decisions and the first without, among the study's hands. */
function firstHands(): { control: number; without: number } {
  const ids = Array.from({ length: 300 }, (_, id) => id);
  const decided = (id: number): boolean => playOffs(id, 0, 6).decisions > 0;
  return { control: ids.find(decided) ?? -1, without: ids.find((id) => !decided(id)) ?? -1 };
}

/** The guesses and whole hands of a tally are within their counts. */
function inRange(t: OffTally): void {
  assert.ok(t.voidsGuess <= t.guesses && t.playGuess <= t.guesses && t.blindGuess <= 100 * t.guesses);
  assert.ok(t.botMade <= t.decisions && t.playMade <= t.decisions && t.voidsPoints <= 51 * t.decisions);
}

test("a hand without control has no decisions; one with control has, each a choice of offs", () => {
  const { control, without } = firstHands();
  assert.ok(control >= 0 && without >= 0);
  assert.equal(playOffs(without, 0, 6).games, 6);
  const t = playOffs(control, 0, 6);
  assert.ok(t.decisions <= 6 && t.offs >= 2 * t.decisions);
  assert.ok(t.readSafe <= t.decisions && t.bestSafe <= t.decisions && t.readSafe <= t.bestSafe);
  assert.ok(t.randomSafe <= t.offs && t.readPartner <= t.readSafe);
  assert.ok(t.tellSafe <= t.decisions && t.tellSafe <= t.bestSafe && t.tellPartner <= t.tellSafe);
  assert.ok(t.botSafe + t.botTrump <= t.decisions, "the bot leads an off or its last trump");
  inRange(t);
  assert.deepEqual(addOffs(playOffs(control, 0, 2), playOffs(control, 2, 6)), t, "the same in pieces");
  assert.ok(deepHand(control).includes(`${t.trump}${t.trump}` as never));
});

test("the results file reads back, and the score sums every hand", () => {
  const one = {
    ...NO_OFFS,
    trump: "6",
    games: 4,
    decisions: 3,
    offs: 7,
    readSafe: 2,
    randomSafe: 3,
    bestSafe: 3,
    readSure: 210,
  };
  const results = new Map([[12, one]]);
  assert.deepEqual(fromOffsCsv(offsCsv(results)), results);
  assert.match(
    offsSummary(results),
    /^3 off decisions\. Our side took the trick: bot 0% .*reading voids 67%, .*random 43%, best 100%/,
  );
  assert.equal(offsSummary(new Map()), "No off decisions yet.");
});

test("the tile that beats an off is the top one out in its suit", () => {
  const c = { kind: "pip", pip: 7 } as const;
  const hands = [["74", "65"], ["66", "63"], ["64"], ["55"], ["60"], ["52"]];
  const s = { hands } as unknown as GameState;
  assert.equal(topBeater(s, c, "65"), "66");
  assert.equal(topBeater(s, c, "55" as Tile), undefined);
});
