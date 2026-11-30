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
  assert.equal(isLegalBid(T42, pts(30), null, opts), true);
  assert.equal(isLegalBid(T42, pts(29), null, opts), false);
  assert.equal(isLegalBid(T42, pts(43), null, opts), false);
  assert.equal(isLegalBid(T42, pts(35), pts(35), opts), false);
  assert.equal(isLegalBid(T42, pts(36), pts(35), opts), true);
});

test("the opening mark bid is at most 2x, and after that only one more mark", () => {
  assert.equal(isLegalBid(T42, marks(2), null, opts), true);
  assert.equal(isLegalBid(T42, marks(3), null, opts), false);
  assert.equal(isLegalBid(T42, marks(2), pts(35), opts), true);
  assert.equal(isLegalBid(T42, marks(3), pts(42), opts), false);
  assert.equal(isLegalBid(T42, marks(3), marks(2), opts), true);
  assert.equal(isLegalBid(T42, marks(4), marks(2), opts), false);
  assert.equal(isLegalBid(T42, pts(42), marks(2), opts), false);
});

test("Nello may be declared with any bid, which ranks by its points alone", () => {
  assert.equal(isLegalBid(T42, nelloAt(30), null, opts), true);
  assert.equal(isLegalBid(T42, nelloAt(41), pts(35), opts), true);
  assert.equal(isLegalBid(T42, marks(1, true), null, opts), true);
  assert.equal(isLegalBid(T42, nelloAt(29), null, opts), false);
  assert.equal(isLegalBid(T42, nelloAt(30), pts(30), opts), false);
  assert.equal(isLegalBid(T42, pts(30), nelloAt(30), opts), false);
  assert.equal(isLegalBid(T42, pts(31), nelloAt(30), opts), true);
  assert.equal(isLegalBid(T42, { points: 41, marks: 2, nello: true }, null, opts), false);
});

test("with Nello restricted to 1x first, Nello is 1 mark until someone bids 42", () => {
  assert.equal(isLegalBid(T42, marks(2, true), null, opts), false);
  assert.equal(isLegalBid(T42, marks(2, true), pts(40), opts), false);
  assert.equal(isLegalBid(T42, marks(2, true), pts(42), opts), true);
  assert.equal(isLegalBid(T42, marks(2, true), nelloAt(42), opts), true);
  assert.equal(isLegalBid(T42, nelloAt(36), pts(35), opts), true);
  const free = { ...opts, nelloRestrictFirst: false };
  assert.equal(isLegalBid(T42, marks(2, true), null, free), true);
});

test("bid choices list exactly the legal bids, each with and without Nello", () => {
  const opening = bidChoices(T42, null, opts);
  assert.equal(opening.length, 13 + 1 + 13);
  assert.ok(opening.every((b) => isLegalBid(T42, b, null, opts)));
  assert.deepEqual(
    opening.filter((b) => b.nello).map((b) => b.points),
    Array.from({ length: 13 }, (_, i) => 30 + i),
  );
  assert.equal(bidChoices(T42, null, { ...opts, nelloRestrictFirst: false }).length, 13 + 1 + 13 + 1);
  assert.deepEqual(bidChoices(T42, pts(40), opts), [pts(41), pts(42), marks(2), nelloAt(41), nelloAt(42)]);
  assert.deepEqual(bidChoices(T42, marks(3), opts), [marks(4), marks(4, true)]);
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

test("an ordinary bid may name any pip, doubles or no trump, or Nello", () => {
  const trumps = ["pip", "pip", "pip", "pip", "pip", "pip", "pip", "doubles", "noTrump"];
  assert.deepEqual(kinds(pts(30), null), [...trumps, "nello", "nello"]);
  assert.deepEqual(kinds(pts(30), null, { ...opts, nelloDoubles: "regular" }), [...trumps, "nello"]);
  assert.deepEqual(kinds(pts(30), null, { ...opts, mustDeclareNello: true }), trumps);
  const picks = { ...opts, doublesFollowMe: "bidderPicks" as const };
  assert.equal(kinds(pts(30), null, picks).filter((k) => k === "doubles").length, 2);
});

test("an undeclared Nello is open only where declaring it would have been legal", () => {
  assert.ok(kinds(marks(1), null).includes("nello"));
  assert.ok(kinds(pts(30), null).includes("nello"));
  assert.ok(kinds(pts(41), pts(40)).includes("nello"));
  assert.ok(!kinds(marks(2), null).includes("nello"));
  assert.ok(!kinds(marks(2), pts(40)).includes("nello"));
  assert.ok(kinds(marks(2), pts(42)).includes("nello"));
  assert.ok(kinds(marks(2), null, { ...opts, nelloRestrictFirst: false }).includes("nello"));
  assert.ok(!kinds(marks(1), null, { ...opts, mustDeclareNello: true }).includes("nello"));
  assert.ok(!kinds(pts(30), null, { ...opts, mustDeclareNello: true }).includes("nello"));
});
