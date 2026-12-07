// The auction and what its winner may choose (docs/RULES-T42.md sections 2 and 3, RULES-TN51.md 2 and 3). One bid
// or pass per seat.
//
// A bid is points from the game's minimum to all the points in a hand (42 in Texas 42, 51 in Tennessee 51) for 1
// mark, a mark bid ("2x", "3x" ...): all the points for N marks, or a Nello bid, which carries no point number (it is
// all the points with `nello`) and is worth its marks. Bids rank on one ladder (R-046): the points bids, then Nello for
// 1 mark, then 2 marks (84 or a 2-mark Nello), then 3 marks, and so on. So a Nello beats every points bid, 42 included,
// and no points bid beats a Nello. A Nello's marks are never the bidder's choice: the first Nello (opening, or over a
// points bid) is 1 mark, and from any mark bid the only higher bid is exactly one more mark, Nello or not. The opening
// bid is at most 2 marks.

import type { Contract } from "../core/contract.ts";
import { trumpContracts } from "../core/contract.ts";
import type { Options } from "./options.ts";
import { followMeChoices } from "./options.ts";
import type { Ruleset } from "./ruleset.ts";

export interface Bid {
  readonly points: number;
  readonly marks: number;
  /** The bidder declares Nello with this bid. */
  readonly nello: boolean;
}

/** The highest mark bid allowed as the first mark bid of a hand. */
const OPENING_MARKS = 2;

function wellFormed(rules: Ruleset, bid: Bid): boolean {
  if (!Number.isInteger(bid.points) || !Number.isInteger(bid.marks)) return false;
  if (bid.points < rules.minBid || bid.points > rules.allPoints || bid.marks < 1) return false;
  return bid.points === rules.allPoints || (bid.marks === 1 && !bid.nello);
}

/** A points bid: 1 mark for a number of points, not a Nello. */
function isPointsBid(bid: Bid): boolean {
  return bid.marks === 1 && !bid.nello;
}

/** Whether `bid` beats the standing high bid on the ladder. */
function beats(bid: Bid, high: Bid | null): boolean {
  if (high !== null && !isPointsBid(high)) return bid.marks === high.marks + 1;
  if (bid.nello) return bid.marks === 1;
  if (bid.marks > 1) return bid.marks === OPENING_MARKS;
  return high === null || bid.points > high.points;
}

export function isLegalBid(rules: Ruleset, bid: Bid, high: Bid | null): boolean {
  return wellFormed(rules, bid) && beats(bid, high);
}

/** The Nello bid worth `marks`. */
export function nelloBid(rules: Ruleset, marks: number): Bid {
  return { points: rules.allPoints, marks, nello: true };
}

/** Every bid legal over `high`, lowest first, without Nello and then the one Nello. */
export function bidChoices(rules: Ruleset, high: Bid | null): Bid[] {
  const candidates: Bid[] = [];
  for (let points = rules.minBid; points <= rules.allPoints; points++)
    candidates.push({ points, marks: 1, nello: false });
  const topMarks = high === null || isPointsBid(high) ? OPENING_MARKS : high.marks + 1;
  for (let marks = 2; marks <= topMarks; marks++) candidates.push({ points: rules.allPoints, marks, nello: false });
  for (let marks = 1; marks <= topMarks; marks++) candidates.push(nelloBid(rules, marks));
  return candidates.filter((b) => isLegalBid(rules, b, high));
}

/** The Nellos a bidder may play: the table's, or either way of playing the doubles when the bidder picks. */
export function nelloChoices(options: Options): Contract[] {
  if (options.nelloDoubles === "bidderPicks") {
    return [
      { kind: "nello", doublesOwnSuit: false },
      { kind: "nello", doublesOwnSuit: true },
    ];
  }
  return [{ kind: "nello", doublesOwnSuit: options.nelloDoubles === "ownSuit" }];
}

/**
 * The contracts the winner of `bid` may choose; `before` is the high bid it beat. A declared Nello allows only Nello.
 * An undeclared Nello is open only to a bid of all the points or more (John, 2026-12-07: a 31 can't turn into a
 * Nello), and only where a Nello for the same marks could have been bid instead, so its marks are never the bidder's
 * choice: after a 2x won over a points bid, no Nello.
 */
export function contractChoices(rules: Ruleset, bid: Bid, before: Bid | null, options: Options): Contract[] {
  if (bid.nello) return nelloChoices(options);
  const undeclared =
    !options.mustDeclareNello && bid.points >= rules.allPoints && isLegalBid(rules, nelloBid(rules, bid.marks), before);
  const nello = undeclared ? nelloChoices(options) : [];
  return [...trumpContracts(rules.pips, followMeChoices(options)), ...nello];
}
