// The offense-against-defense test's standings (John, 2026-12-20): every character meets every other and itself
// equally; each hand counts for the offense (bid rate, made, average bid), the defense (sets) or the character against
// itself; kept apart from the ratings and read back from storage.

import { test } from "node:test";
import assert from "node:assert/strict";
import { CHARACTERS } from "../../../src/engine/ai/characters.ts";
import type { Result } from "../../../src/engine/ai/tournament.ts";
import {
  freshOffDef,
  nextOffDefJob,
  offDefFrom,
  offDefRows,
  offDefText,
  takeOffDef,
} from "../../../src/client/ui/offdef.ts";

test("every pair of characters, a character with itself too, meets once before any meets twice", () => {
  const t = freshOffDef();
  const pairs = (CHARACTERS.length * (CHARACTERS.length + 1)) / 2;
  const seen = new Set<string>();
  for (let k = 0; k < pairs; k++) {
    const job = nextOffDefJob(t, "tn51");
    assert.equal(job.test, "offDef");
    seen.add(job.who.join("-"));
  }
  assert.equal(seen.size, pairs);
  assert.equal(t.tn51.next, pairs);
});

const result = (who: number[], made: boolean[]): Result => ({
  kind: "offDef",
  game: "tn51",
  i: 0,
  who,
  hands: made.map((m, k) => ({
    offense: (k % 2) as 0 | 1,
    offSeats: 3,
    made: m,
    level: 36,
    special: "",
    offPts: m ? 40 : 10,
    defPts: m ? 11 : 41,
    passed: 1,
  })),
  record: [],
});

function counted(): ReturnType<typeof freshOffDef> {
  const t = freshOffDef();
  takeOffDef(t, result([0, 1], [true, false, true, true]));
  takeOffDef(t, result([2, 2], [true, false]));
  return t;
}

test("a hand counts for the offense and for the defense", () => {
  const rows = offDefRows(counted().tn51);
  const pip = rows.find((r) => r.c === 0);
  const lulu = rows.find((r) => r.c === 1);
  assert.deepEqual([pip?.offHands, pip?.offMade, pip?.offRate, pip?.offBid], [2, 1, 0.5, 36], "Pip's offense");
  assert.deepEqual([lulu?.defHands, lulu?.defSet], [2, 0], "Lulu set none of Pip's two bids");
  assert.deepEqual([lulu?.offHands, lulu?.offMade, pip?.defSet], [2, 0.5, 0.5]);
});

test("a character against itself counts apart; the standings read back and print", () => {
  const t = counted();
  const self = offDefRows(t.tn51).find((r) => r.c === 2);
  assert.deepEqual([self?.selfHands, self?.selfMade, self?.offHands], [2, 0.5, 0]);
  assert.equal(t.tn51.games, 2);
  assert.deepEqual(offDefFrom(JSON.stringify(t)), t, "read back from storage");
  assert.equal(offDefFrom("garbage").tn51.games, 0);
  assert.match(offDefText(t), /Pip: offense bid on 50% of deals, made 100% of 2/);
});
