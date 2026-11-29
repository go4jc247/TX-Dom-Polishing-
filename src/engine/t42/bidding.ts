// The auction and what its winner may choose (docs/RULES-T42.md sections 2 and 3). One bid or pass per seat.
//
// A bid is points 30 to 42 for 1 mark, or a mark bid ("2x", "3x" ...): 42 points for N marks. The opening bid is at
// most 2x; once someone has bid marks, the only higher bid is one more mark. Nello is declared as part of a 42-level
// bid, so "Nello declared" belongs to the bid that wins, never to whoever declared it last.

import { DOUBLE_SIX_PIPS } from "../tiles.ts";
import type { Contract } from "../core/contract.ts";
import type { Options } from "./options.ts";

export interface Bid {
  readonly points: number;
  readonly marks: number;
  /** The bidder declares Nello with this bid. */
  readonly nello: boolean;
}

export const MIN_BID = 30;
export const ALL_POINTS = 42;
/** The highest mark bid allowed as the first mark bid of a hand. */
const OPENING_MARKS = 2;

function wellFormed(bid: Bid): boolean {
  if (!Number.isInteger(bid.points) || !Number.isInteger(bid.marks)) return false;
  if (bid.points < MIN_BID || bid.points > ALL_POINTS || bid.marks < 1) return false;
  const fortyTwo = bid.points === ALL_POINTS;
  return (bid.marks === 1 || fortyTwo) && (!bid.nello || fortyTwo);
}

/** Whether `bid` beats the standing high bid under the jump rules. */
function beats(bid: Bid, high: Bid | null): boolean {
  if (high === null) return bid.marks <= OPENING_MARKS;
  if (high.marks > 1) return bid.marks === high.marks + 1;
  if (bid.marks === 1) return bid.points > high.points;
  return bid.marks === OPENING_MARKS;
}

/** With "Nello restricted to 1x first", Nello is worth 1 mark until someone has bid 42 or more. */
function nelloAllowed(bid: Bid, high: Bid | null, options: Options): boolean {
  if (!bid.nello || !options.nelloRestrictFirst) return true;
  const below42 = high === null || (high.marks === 1 && high.points < ALL_POINTS);
  return !below42 || bid.marks === 1;
}

export function isLegalBid(bid: Bid, high: Bid | null, options: Options): boolean {
  return wellFormed(bid) && beats(bid, high) && nelloAllowed(bid, high, options);
}

/** Every bid legal over `high`, lowest first, each 42-level bid with and without Nello. */
export function bidChoices(high: Bid | null, options: Options): Bid[] {
  const candidates: Bid[] = [];
  for (let points = MIN_BID; points <= ALL_POINTS; points++) candidates.push({ points, marks: 1, nello: false });
  const topMarks = high === null || high.marks === 1 ? OPENING_MARKS : high.marks + 1;
  for (let marks = 2; marks <= topMarks; marks++) candidates.push({ points: ALL_POINTS, marks, nello: false });
  const withNello = candidates.filter((b) => b.points === ALL_POINTS).map((b) => ({ ...b, nello: true }));
  return [...candidates, ...withNello].filter((b) => isLegalBid(b, high, options));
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
export function contractChoices(bid: Bid, before: Bid | null, options: Options): Contract[] {
  if (bid.nello) return nelloChoices(options);
  const pips: Contract[] = DOUBLE_SIX_PIPS.map((pip) => ({ kind: "pip", pip }));
  const follow = options.doublesFollowMe === "bidderPicks" ? [true, false] : [options.doublesFollowMe === "on"];
  const doubles: Contract[] = follow.map((followMe) => ({ kind: "doubles", followMe }));
  const undeclared = !options.mustDeclareNello && isLegalBid({ ...bid, nello: true }, before, options);
  const nello = undeclared ? nelloChoices(options) : [];
  return [...pips, ...doubles, { kind: "noTrump" }, ...nello];
}
