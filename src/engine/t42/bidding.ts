// The auction and what its winner may choose (docs/RULES-T42.md sections 2 and 3, RULES-TN51.md 2 and 3). One bid
// or pass per seat.
//
// A bid is points from the game's minimum to all the points in a hand (42 in Texas 42, 51 in Tennessee 51) for 1
// mark, or a mark bid ("2x", "3x" ...): all the points for N marks. The opening bid is at most 2x; once someone has
// bid marks, the only higher bid is one more mark. Nello is declared as part of a bid of all the points, so "Nello
// declared" belongs to the bid that wins, never to whoever declared it last.

import type { Contract } from "../core/contract.ts";
import type { Options } from "./options.ts";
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
  const allIn = bid.points === rules.allPoints;
  return (bid.marks === 1 || allIn) && (!bid.nello || allIn);
}

/** Whether `bid` beats the standing high bid under the jump rules. */
function beats(bid: Bid, high: Bid | null): boolean {
  if (high === null) return bid.marks <= OPENING_MARKS;
  if (high.marks > 1) return bid.marks === high.marks + 1;
  if (bid.marks === 1) return bid.points > high.points;
  return bid.marks === OPENING_MARKS;
}

/** With "Nello restricted to 1x first", Nello is worth 1 mark until someone has bid all the points or more. */
function nelloAllowed(rules: Ruleset, bid: Bid, high: Bid | null, options: Options): boolean {
  if (!bid.nello || !options.nelloRestrictFirst) return true;
  const belowAll = high === null || (high.marks === 1 && high.points < rules.allPoints);
  return !belowAll || bid.marks === 1;
}

export function isLegalBid(rules: Ruleset, bid: Bid, high: Bid | null, options: Options): boolean {
  return wellFormed(rules, bid) && beats(bid, high) && nelloAllowed(rules, bid, high, options);
}

/** Every bid legal over `high`, lowest first, each bid of all the points with and without Nello. */
export function bidChoices(rules: Ruleset, high: Bid | null, options: Options): Bid[] {
  const candidates: Bid[] = [];
  for (let points = rules.minBid; points <= rules.allPoints; points++)
    candidates.push({ points, marks: 1, nello: false });
  const topMarks = high === null || high.marks === 1 ? OPENING_MARKS : high.marks + 1;
  for (let marks = 2; marks <= topMarks; marks++) candidates.push({ points: rules.allPoints, marks, nello: false });
  const withNello = candidates.filter((b) => b.points === rules.allPoints).map((b) => ({ ...b, nello: true }));
  return [...candidates, ...withNello].filter((b) => isLegalBid(rules, b, high, options));
}

function nelloChoices(options: Options): Contract[] {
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
 * An undeclared Nello is open only where declaring it with this bid would have been legal, so "Nello restricted to
 * 1x first" can't be dodged by not declaring.
 */
export function contractChoices(rules: Ruleset, bid: Bid, before: Bid | null, options: Options): Contract[] {
  if (bid.nello) return nelloChoices(options);
  const pips: Contract[] = rules.pips.map((pip) => ({ kind: "pip", pip }));
  const follow = options.doublesFollowMe === "bidderPicks" ? [true, false] : [options.doublesFollowMe === "on"];
  const doubles: Contract[] = follow.map((followMe) => ({ kind: "doubles", followMe }));
  const undeclared = !options.mustDeclareNello && isLegalBid(rules, { ...bid, nello: true }, before, options);
  const nello = undeclared ? nelloChoices(options) : [];
  return [...pips, ...doubles, { kind: "noTrump" }, ...nello];
}
