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

test("Nello is declared only with a 42-level bid", () => {
  assert.equal(isLegalBid(T42, { points: 41, marks: 1, nello: true }, null, opts), false);
  assert.equal(isLegalBid(T42, marks(1, true), null, opts), true);
});

test("with Nello restricted to 1x first, Nello is 1 mark until someone bids 42", () => {
  assert.equal(isLegalBid(T42, marks(2, true), null, opts), false);
  assert.equal(isLegalBid(T42, marks(2, true), pts(40), opts), false);
  assert.equal(isLegalBid(T42, marks(2, true), pts(42), opts), true);
  const free = { ...opts, nelloRestrictFirst: false };
  assert.equal(isLegalBid(T42, marks(2, true), null, free), true);
});

test("bid choices list exactly the legal bids", () => {
  const opening = bidChoices(T42, null, opts);
  assert.equal(opening.length, 13 + 1 + 1);
  assert.ok(opening.every((b) => isLegalBid(T42, b, null, opts)));
  assert.deepEqual(bidChoices(T42, marks(3), opts), [marks(4), marks(4, true)]);
});

test("a declared Nello leaves only Nello to choose", () => {
  assert.deepEqual(kinds(marks(1, true), null), ["nello"]);
  const picks = { ...opts, nelloDoubles: "bidderPicks" as const };
  assert.deepEqual(kinds(marks(1, true), null, picks), ["nello", "nello"]);
});

test("an ordinary bid may name any pip, doubles or no trump", () => {
  assert.deepEqual(kinds(pts(30), null), ["pip", "pip", "pip", "pip", "pip", "pip", "pip", "doubles", "noTrump"]);
  const picks = { ...opts, doublesFollowMe: "bidderPicks" as const };
  assert.equal(kinds(pts(30), null, picks).filter((k) => k === "doubles").length, 2);
});

test("an undeclared Nello is open only where declaring it would have been legal", () => {
  assert.ok(kinds(marks(1), null).includes("nello"));
  assert.ok(!kinds(marks(2), null).includes("nello"));
  assert.ok(kinds(marks(2), pts(42)).includes("nello"));
  assert.ok(!kinds(pts(41), null).includes("nello"));
  assert.ok(!kinds(marks(1), null, { ...opts, mustDeclareNello: true }).includes("nello"));
});
