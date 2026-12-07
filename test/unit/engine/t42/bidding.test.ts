import { test } from "node:test";
import assert from "node:assert/strict";
import type { Bid } from "../../../../src/engine/t42/bidding.ts";
import { bidChoices, contractChoices, isLegalBid } from "../../../../src/engine/t42/bidding.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";

const opts = DEFAULT_OPTIONS;
const pts = (points: number): Bid => ({ points, marks: 1, nello: false });
const marks = (n: number, nello = false): Bid => ({ points: 42, marks: n, nello });
const nelloAt = (points: number): Bid => ({ points, marks: 1, nello: true });
const kinds = (bid: Bid, before: Bid | null, options: Options = opts): string[] =>
  contractChoices(T42, bid, before, options).map((c) => c.kind);

test("bids run from 30 to 42 and must top the high bid", () => {
  assert.equal(isLegalBid(T42, pts(30), null), true);
  assert.equal(isLegalBid(T42, pts(29), null), false);
  assert.equal(isLegalBid(T42, pts(43), null), false);
  assert.equal(isLegalBid(T42, pts(35), pts(35)), false);
  assert.equal(isLegalBid(T42, pts(36), pts(35)), true);
});

test("the opening mark bid is at most 2x, and after that only one more mark", () => {
  assert.equal(isLegalBid(T42, marks(2), null), true);
  assert.equal(isLegalBid(T42, marks(3), null), false);
  assert.equal(isLegalBid(T42, marks(2), pts(35)), true);
  assert.equal(isLegalBid(T42, marks(3), pts(42)), false);
  assert.equal(isLegalBid(T42, marks(3), marks(2)), true);
  assert.equal(isLegalBid(T42, marks(4), marks(2)), false);
  assert.equal(isLegalBid(T42, pts(42), marks(2)), false);
});

// R-046, Josh: "nello beats 42, 42 does not beat nello. first nelo is always 1 point. to over bid nelo with nelo, the
// second one has to be 2 marks. 84 beats nelo. nelo 3 marks beats 84 (they always go up a mark)"
const nello = marks(1, true);

test("a Nello carries no point number: a 30 or 41 Nello is not a bid (R-046)", () => {
  assert.equal(isLegalBid(T42, nello, null), true);
  assert.equal(isLegalBid(T42, nelloAt(30), null), false);
  assert.equal(isLegalBid(T42, nelloAt(41), pts(35)), false);
  assert.equal(isLegalBid(T42, { points: 41, marks: 2, nello: true }, null), false);
});

test("no points bid beats a Nello, 31 and 42 included, and a Nello beats 42 (R-046)", () => {
  assert.equal(isLegalBid(T42, pts(31), nello), false);
  assert.equal(isLegalBid(T42, pts(42), nello), false);
  // A Nello saved with a point number (before R-046) still stands above every points bid.
  assert.equal(isLegalBid(T42, pts(31), nelloAt(30)), false);
  assert.equal(isLegalBid(T42, pts(42), nelloAt(41)), false);
  assert.equal(isLegalBid(T42, nello, pts(42)), true);
  assert.equal(isLegalBid(T42, nello, pts(30)), true);
});

test("over a Nello only 2 marks: 84 or a 2-mark Nello, never a second 1-mark Nello or 3x (R-046)", () => {
  assert.deepEqual(bidChoices(T42, nello), [marks(2), marks(2, true)]);
  assert.equal(isLegalBid(T42, nello, nello), false);
  assert.equal(isLegalBid(T42, marks(3), nello), false);
  assert.equal(isLegalBid(T42, marks(3, true), nello), false);
});

test("from any mark bid the next is one mark more, Nello or not: 84 then a 3-mark Nello (R-046)", () => {
  assert.equal(isLegalBid(T42, marks(3, true), marks(2)), true);
  assert.equal(isLegalBid(T42, marks(2, true), marks(2)), false);
  assert.equal(isLegalBid(T42, marks(2), marks(2, true)), false);
  assert.equal(isLegalBid(T42, marks(3), marks(2, true)), true);
  assert.equal(isLegalBid(T42, marks(4, true), marks(3)), true);
});

test("the first Nello is always 1 mark, opening or over any points bid: its marks are never the bidder's choice (R-046)", () => {
  assert.equal(isLegalBid(T42, marks(2, true), null), false);
  assert.equal(isLegalBid(T42, marks(2, true), pts(40)), false);
  assert.equal(isLegalBid(T42, marks(2, true), pts(42)), false);
  assert.equal(isLegalBid(T42, marks(3, true), null), false);
});

test("bid choices list exactly the legal bids, then the one legal Nello", () => {
  const opening = bidChoices(T42, null);
  assert.equal(opening.length, 13 + 1 + 1);
  assert.ok(opening.every((b) => isLegalBid(T42, b, null)));
  assert.deepEqual(opening.at(-1), nello);
  assert.deepEqual(bidChoices(T42, pts(40)), [pts(41), pts(42), marks(2), nello]);
  assert.deepEqual(bidChoices(T42, pts(42)), [marks(2), nello]);
  assert.deepEqual(bidChoices(T42, marks(3)), [marks(4), marks(4, true)]);
});

test("a declared Nello leaves only Nello to choose: by default Regular or Doubles catch doubles (R-033)", () => {
  assert.deepEqual(contractChoices(T42, marks(1, true), null, opts), [
    { kind: "nello", doublesOwnSuit: false },
    { kind: "nello", doublesOwnSuit: true },
  ]);
  for (const nelloDoubles of ["regular", "ownSuit"] as const) {
    const fixed = contractChoices(T42, marks(1, true), null, {
      ...opts,
      nelloDoubles,
    });
    assert.deepEqual(fixed, [{ kind: "nello", doublesOwnSuit: nelloDoubles === "ownSuit" }]);
  }
});

test("a bid of 42 may name any pip, doubles or no trump, or Nello", () => {
  const trumps = ["pip", "pip", "pip", "pip", "pip", "pip", "pip", "doubles", "noTrump"];
  assert.deepEqual(kinds(marks(1), null), [...trumps, "nello", "nello"]);
  assert.deepEqual(kinds(marks(1), null, { ...opts, nelloDoubles: "regular" }), [...trumps, "nello"]);
  assert.deepEqual(kinds(marks(1), null, { ...opts, mustDeclareNello: true }), trumps);
  const picks = { ...opts, doublesFollowMe: "bidderPicks" as const };
  assert.equal(kinds(pts(30), null, picks).filter((k) => k === "doubles").length, 2);
});

test("an undeclared Nello is open only where declaring it would have been legal", () => {
  assert.ok(kinds(marks(1), null).includes("nello"));
  // John, 2026-12-07: a points bid below 42 can't turn into a Nello
  assert.ok(!kinds(pts(30), null).includes("nello"));
  assert.ok(!kinds(pts(31), pts(30)).includes("nello"));
  assert.ok(!kinds(pts(41), pts(40)).includes("nello"));
  assert.ok(!kinds(marks(2), null).includes("nello"));
  assert.ok(!kinds(marks(2), pts(40)).includes("nello"));
  assert.ok(!kinds(marks(2), pts(42)).includes("nello"));
  assert.ok(kinds(marks(3), marks(2)).includes("nello"));
  assert.ok(!kinds(marks(1), null, { ...opts, mustDeclareNello: true }).includes("nello"));
  assert.ok(!kinds(pts(30), null, { ...opts, mustDeclareNello: true }).includes("nello"));
});
