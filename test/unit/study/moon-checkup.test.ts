// The Texas Moon check-up: its cases, tallies, results file and score line.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addCheckup,
  casesOf,
  checkupCsv,
  checkupSummary,
  fromCheckupCsv,
  NO_CHECKUP,
  playCheckup,
  WAYS,
} from "../../../src/study/moon-checkup.ts";

test("every hand rechecks one suit widow at 5 and 6, and adds every widow and bid where the bot names no trump", () => {
  assert.deepEqual(casesOf(0), ["0.5.suit.3", "0.6.suit.7"]);
  const nt = casesOf(2).filter((c) => c.includes(".nt."));
  assert.ok(nt.length > 0 && nt.every((c) => /^\d+\.[4-7]\.nt\.[0-7]$/.test(c)));
});

test("games add up, and the results file reads back what it wrote", () => {
  const t = addCheckup(addCheckup(NO_CHECKUP, playCheckup(2, 0, 2)), playCheckup(2, 2, 3));
  assert.equal(t.games, 3);
  assert.equal(t.made.length, t.cases.length * WAYS * 2);
  assert.ok(
    t.made.every((n, i) => n <= (i % 2 === 0 ? 2 : 1)),
    "no more makes than deals on each half",
  );
  const back = fromCheckupCsv(checkupCsv(new Map([[2, t]])));
  assert.deepEqual(back.get(2), t);
  assert.equal(fromCheckupCsv("id,hand,games,cases,made\n2,x,3,0.5.suit.3,1 2\n").size, 0, "wrong count of numbers");
});

test("the fair best is picked on one half of the deals and scored on the other", () => {
  // One suit case, the bot's discard 1, two deals (one even, one odd). Way 2 makes only on the even deal, way 3
  // only on the odd: each half's best fails on the other half, so the fair best makes nothing.
  const made = Array.from({ length: WAYS * 2 }, () => 0);
  made[2 * 2] = 1;
  made[3 * 2 + 1] = 1;
  made[1 * 2] = 1;
  const t = { games: 2, cases: ["0.5.suit.1"], made };
  assert.match(
    checkupSummary(new Map([[0, t]])),
    /Suit hands at 5 and 6: 2 deals\. Made: bot 50%, widow back 0%, its second trump 0%, best discard \(fair\) 0%, best in hindsight 50%\./,
  );
});
