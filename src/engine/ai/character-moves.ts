// A character's own touches on the full bot's move (R-098): how it judges and dares a bid, the special bids it knows,
// and the slips of a less steady, more forgetful or less team-minded player. The Professor's skills (character.ts's
// FULL) change nothing, so the full bot's move comes back as it was.

import type { Action as AnyAction, SeatView as AnyView } from "../games.ts";
import type { Tile } from "../tiles.ts";
import type { Bid } from "../t42/bidding.ts";
import type { Action } from "../t42/state.ts";
import type { SeatView } from "../t42/view.ts";
import type { MoonBid } from "../moon/state.ts";
import type { MoonView } from "../moon/view.ts";
import { trickWinner } from "../core/contract.ts";
import { teamOf } from "../seats.ts";
import { know } from "./knowledge.ts";
import { trumpPlay } from "./play.ts";
import type { Skills } from "./character.ts";
import { draw, skills } from "./character.ts";

/** A key for the position, so each of the character's chances is drawn once per position. */
const keyOf = (view: AnyView): string =>
  JSON.stringify([view.seat, view.handNo, view.hand, view.tricks.length, view.trick, view.phase]);

/** How much a hand looks worth at face value: its longest suit and its doubles. */
export function faceValue(hand: readonly Tile[]): number {
  let longest = 0;
  for (let pip = 0; pip <= 7; pip++) longest = Math.max(longest, hand.filter((t) => t.includes(String(pip))).length);
  return longest + hand.filter((t) => t[0] === t[1]).length;
}

/** Bid points by face value, Tennessee 51 then Texas 42: [face value, points] pairs, lowest first. */
const FACE_POINTS = {
  tn51: [
    [4, 34],
    [5, 36],
    [6, 38],
    [7, 40],
    [8, 42],
  ],
  t42: [
    [5, 30],
    [6, 32],
    [7, 34],
    [8, 36],
    [9, 38],
  ],
} as const;

function facePoints(view: SeatView): number | null {
  const fv = faceValue(view.hand);
  let points: number | null = null;
  for (const [at, p] of FACE_POINTS[view.game]) if (fv >= at) points = p;
  return points;
}

/** A partnership bid of at least `points` from the plain bids on offer, else a pass. */
function pickFrom(view: SeatView, points: number | null): Action {
  const pass: Action = { type: "pass" };
  if (points === null) return view.legal.find((a) => a.type === "pass") ?? pass;
  const plain = view.legal.flatMap((a): Bid[] =>
    a.type === "bid" && !a.bid.nello && a.bid.marks === 1 ? [a.bid] : [],
  );
  const at = plain.filter((b) => b.points >= points).sort((a, b) => a.points - b.points)[0];
  return at === undefined ? (view.legal.find((a) => a.type === "pass") ?? pass) : { type: "bid", bid: at };
}

const lowestBid = (view: SeatView): number | null =>
  view.legal.find((a): a is Extract<Action, { type: "bid" }> => a.type === "bid")?.bid.points ?? null;

/** The points of a plain partnership bid (one mark, not Nello); null for anything else. */
const plainPoints = (a: Action): number | null =>
  a.type === "bid" && a.bid.marks === 1 && !a.bid.nello ? a.bid.points : null;

/** Whether a middling bidder misjudges this hand by a step (never at 8 and over). */
const misjudges = (view: AnyView, s: Skills): boolean =>
  s.bid <= 7 && draw(`misjudge${keyOf(view)}`) < (8 - s.bid) * 0.1;

/** The special bids it doesn't know (Special 3 or less): Nello becomes a pass, a mark bid all the points. */
function plainOnly(view: SeatView, action: Action, s: Skills): Action {
  if (action.type !== "bid" || s.special > 3 || (!action.bid.nello && action.bid.marks === 1)) return action;
  return action.bid.nello ? pickFrom(view, null) : pickFrom(view, 42);
}

/** Its judgment: at face value when low, now and then a step off in the middle. */
function judged(view: SeatView, action: Action, s: Skills): Action {
  const chosen = plainOnly(view, action, s);
  if (s.bid <= 3) return pickFrom(view, facePoints(view));
  if (chosen.type !== "bid" || !misjudges(view, s)) return chosen;
  if (draw(`dir${keyOf(view)}`) < 0.5) return pickFrom(view, chosen.bid.points + 2);
  const lower = chosen.bid.points - 2;
  return lower < (lowestBid(view) ?? 0) ? pickFrom(view, null) : pickFrom(view, lower);
}

/** Its nerve: timid players bid lower or pass; bold ones bid higher, or open on a near hand. */
function dared(view: SeatView, chosen: Action, s: Skills): Action {
  const shift = Math.trunc((s.nerve - 5) / 2);
  const points = plainPoints(chosen);
  if (points !== null && shift !== 0) {
    const target = points + shift * 2;
    return shift < 0 && target < (lowestBid(view) ?? 0) ? pickFrom(view, null) : pickFrom(view, target);
  }
  const near = faceValue(view.hand) >= (view.game === "tn51" ? 4 : 5);
  return chosen.type === "pass" && s.nerve >= 8 && near ? pickFrom(view, lowestBid(view)) : chosen;
}

const listed = <A>(legal: readonly A[], action: A): boolean =>
  legal.some((a) => JSON.stringify(a) === JSON.stringify(action));

function partnerBid(view: SeatView, action: Action): Action {
  const s = skills();
  const chosen = dared(view, judged(view, action, s), s);
  return listed(view.legal, chosen) ? chosen : action;
}

/** A Texas Moon bid of at least `tricks`, never a shoot, else a pass. */
function moonPick(view: MoonView, tricks: number | null): AnyAction {
  const pass = view.legal.find((a) => a.type === "pass") ?? { type: "pass" as const };
  if (tricks === null) return pass;
  const bids = view.legal.flatMap((a): MoonBid[] => (a.type === "bid" && !a.bid.shoot ? [a.bid] : []));
  const at = bids.filter((b) => b.tricks >= tricks).sort((a, b) => a.tricks - b.tricks)[0];
  return at === undefined ? pass : { type: "bid", bid: at };
}

/** The tricks of a Texas Moon bid that isn't a shoot; null for anything else. */
const moonTricks = (a: AnyAction): number | null =>
  a.type === "bid" && "tricks" in a.bid && !a.bid.shoot ? a.bid.tricks : null;

function moonJudged(view: MoonView, action: AnyAction, s: Skills): AnyAction {
  const shoots = action.type === "bid" && "shoot" in action.bid && action.bid.shoot;
  const chosen = shoots && s.special <= 3 ? moonPick(view, 7) : action;
  const fv = faceValue(view.hand) - 2;
  if (s.bid <= 3) return moonPick(view, fv >= 4 ? Math.min(7, fv) : null);
  const tricks = moonTricks(chosen);
  if (tricks === null || !misjudges(view, s)) return chosen;
  return moonPick(view, tricks + (draw(`dir${keyOf(view)}`) < 0.5 ? 1 : -1));
}

/** Its nerve in Texas Moon: a trick a step for every three of Nerve from 5; bold players open on a near hand. */
function moonDared(view: MoonView, chosen: AnyAction, s: Skills): AnyAction {
  const shift = Math.trunc((s.nerve - 5) / 3);
  const tricks = moonTricks(chosen);
  if (tricks !== null && shift !== 0) return moonPick(view, tricks + shift);
  if (chosen.type !== "pass" || s.nerve < 8 || faceValue(view.hand) - 2 < 3) return chosen;
  const lowest = view.legal.flatMap((a) => (moonTricks(a) === null ? [] : [moonTricks(a)]))[0];
  return moonPick(view, lowest ?? null);
}

function moonBid(view: MoonView, action: AnyAction): AnyAction {
  const s = skills();
  const dared = moonDared(view, moonJudged(view, action, s), s);
  return listed(view.legal, dared) ? dared : action;
}

/** In a partnership game, a tile that takes the trick from a team-mate who is winning it, if any. */
function overtake(view: AnyView, tiles: readonly Tile[]): Tile | null {
  if (view.game === "moon" || view.trick.length === 0 || view.contract?.kind !== "pip") return null;
  const contract = view.contract;
  const winning = trickWinner(view.trick, contract).seat;
  if (winning === view.seat || teamOf(winning) !== teamOf(view.seat)) return null;
  return (
    tiles.find((t) => trickWinner([...view.trick, { seat: view.seat, tile: t }], contract).seat === view.seat) ?? null
  );
}

/** The tile a slip plays instead: the plain play's choice if it differs, else another legal tile. */
function slipTile(view: AnyView, tiles: readonly Tile[], meant: Tile): Tile {
  const plain = view.game === "moon" || view.contract === null ? null : trumpPlay.choose(know(view), tiles);
  if (plain !== null && plain !== meant) return plain;
  const rest = tiles.filter((t) => t !== meant);
  return rest[Math.floor(draw(`pick${keyOf(view)}`) * rest.length)] ?? meant;
}

function slip(view: AnyView, action: AnyAction): AnyAction {
  if (action.type !== "play") return action;
  const s = skills();
  const tiles = view.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  if (tiles.length < 2) return action;
  const key = keyOf(view);
  const over = s.team <= 4 ? overtake(view, tiles) : null;
  if (over !== null && over !== action.tile && draw(`over${key}`) < (5 - s.team) * 0.15)
    return { type: "play", tile: over };
  const done = view.tricks.length / Math.max(1, view.tricks.length + view.hand.length);
  const chance = (10 - s.steady) * 0.025 + (10 - s.memory) * 0.035 * done;
  return draw(`slip${key}`) < chance ? { type: "play", tile: slipTile(view, tiles, action.tile) } : action;
}

/** The full bot's `action` for `view`, as the character moving now (character.ts's `skills`) would make it. */
export function asCharacterWould(view: AnyView, action: AnyAction | null): AnyAction | null {
  if (action === null) return null;
  if (action.type === "bid" || action.type === "pass")
    return view.game === "moon" ? moonBid(view, action) : partnerBid(view, action as Action);
  return slip(view, action);
}
