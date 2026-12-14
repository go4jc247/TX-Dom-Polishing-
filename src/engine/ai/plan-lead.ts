// John's two plans for a bidder's lead, tried by playing the hand out before every lead (John, 2026-12-14: "if it sees
// that pattern, it should run that statistic ... and see if that particular play order gets better results"; R-088).
// Each plan is an order the bidder leads in; it is played to the end of the hand on the deals the bidder reads
// (lead-read.ts), every other seat and every follow as the bots play, and against that the bidder's usual play. A plan
// is taken only when it makes the bid more often, or as often and with more points.
//
// - The run-out: with no trump left in an opponent's hand, the last trumps, then the doubles, the double over an off
//   last, then that off. "It doesn't matter which game you're playing ... you just play out all of your trumps then
//   you play out all of your doubles, saving the double that's covering your off to the very end."
// - Damage control: when an opponent may hold more trumps than the bidder can pull, stop pulling and lead the doubles,
//   hoping an opponent trumps in and spends a trump; then back in with a low trump, and pull with the high one.

import type { Contract } from "../core/contract.ts";
import { isTrump, ledSuit } from "../core/contract.ts";
import type { Seat } from "../seats.ts";
import { apply } from "../t42/game.ts";
import type { GameState } from "../t42/state.ts";
import type { SeatView } from "../t42/view.ts";
import { view as viewAt } from "../t42/view.ts";
import type { Tile } from "../tiles.ts";
import { high, isDouble, low } from "../tiles.ts";
import type { Knowledge } from "./knowledge.ts";
import { know } from "./knowledge.ts";
import { tablePlay } from "./play.ts";
import { note, noting, percent, quietly, tileWord } from "./why.ts";

/** A plan: its name for the log, and the order the bidder leads in. */
export interface LeadPlan {
  readonly name: "run-out" | "damage control";
  readonly order: readonly Tile[];
}

/** A deal the bidder reads, and how much it counts. */
export interface PlanDeal {
  readonly deal: readonly (readonly Tile[])[];
  readonly weight: number;
}

/** How a way of leading did over the deals: the share made, and the bidder's side's points, both weighted. */
export interface PlanResult {
  readonly made: number;
  readonly points: number;
}

const pipsDown = (a: Tile, b: Tile): number => high(b) * 10 + low(b) - (high(a) * 10 + low(a));

/** Whether `off` has its suit's double in `hand` over it (John's "an off covered by a double"). */
function covered(hand: readonly Tile[], off: Tile, c: Contract): boolean {
  return hand.some((t) => isDouble(t) && !isTrump(t, c) && ledSuit(t, c) === ledSuit(off, c));
}

/** The run-out, when the hand is John's pattern: trumps, doubles and at most one off, covered by its double. */
export function runOutPlan(hand: readonly Tile[], c: Contract): LeadPlan | null {
  if (c.kind !== "pip" && c.kind !== "doubles") return null;
  const trumps = hand.filter((t) => isTrump(t, c)).sort(pipsDown);
  const doubles = hand.filter((t) => !isTrump(t, c) && isDouble(t));
  const offs = hand.filter((t) => !isTrump(t, c) && !isDouble(t));
  if (trumps.length === 0 || doubles.length === 0 || offs.length > 1) return null;
  const [off] = offs;
  if (off !== undefined && !covered(hand, off, c)) return null;
  const cover = (d: Tile): boolean => off !== undefined && ledSuit(d, c) === ledSuit(off, c);
  const order = [...trumps, ...doubles.filter((d) => !cover(d)), ...doubles.filter(cover), ...offs];
  return { name: "run-out", order };
}

/** Damage control: the doubles first, then the lowest trump to get back in, then the rest of the trumps, high first. */
export function damagePlan(hand: readonly Tile[], c: Contract): LeadPlan | null {
  if (c.kind !== "pip") return null;
  const trumps = hand.filter((t) => isTrump(t, c)).sort(pipsDown);
  const doubles = hand.filter((t) => !isTrump(t, c) && isDouble(t)).sort(pipsDown);
  const low = trumps.at(-1);
  if (doubles.length === 0 || trumps.length < 2 || low === undefined) return null;
  const rest = hand.filter((t) => !trumps.includes(t) && !doubles.includes(t)).sort(pipsDown);
  return { name: "damage control", order: [...doubles, low, ...trumps.slice(0, -1), ...rest] };
}

/** The tiles `seat` may play in `state`. */
function playable(state: GameState, seat: Seat): { readonly v: SeatView; readonly tiles: Tile[] } {
  const v = viewAt(state, seat);
  return { v, tiles: v.legal.flatMap((a) => (a.type === "play" ? [a.tile] : [])) };
}

/** The move `seat` makes in `state`: the bidder's next planned lead where it can, else as the bots play. */
function nextMove(state: GameState, seat: Seat, bidder: Seat, order: readonly Tile[] | null): unknown {
  const { v, tiles } = playable(state, seat);
  // a lay-down or a call for the double: the first the table offers
  if (tiles.length === 0) return v.legal[0] ?? null;
  const planned = seat === bidder && state.trick.length === 0 ? order?.find((t) => tiles.includes(t)) : undefined;
  const tile = planned ?? (tiles.length === 1 ? tiles[0] : tablePlay(v.options).choose(know(v), tiles));
  return tile === undefined ? null : { type: "play", tile };
}

/** `state` played to the hand's end: the bidder leads by `order` where it can, everything else as the bots play. */
function playedOut(start: GameState, bidder: Seat, order: readonly Tile[] | null): GameState {
  let state = start;
  for (let moves = 0; state.phase === "play" && moves < 64; moves++) {
    const move = nextMove(state, state.turn, bidder, order);
    const applied = move === null ? null : apply(state, state.turn, move);
    if (applied === null || !applied.ok) break;
    state = applied.state;
  }
  return state;
}

/** The whole state of `view` with `deal`'s hands in it. */
function stateOf(view: SeatView, deal: readonly (readonly Tile[])[]): GameState {
  const { seat, hand, handCounts, legal, ...rest } = view;
  void handCounts;
  void legal;
  const hands = deal.map((h, s) => (s === seat ? hand : h));
  return { ...rest, hands } as unknown as GameState;
}

/** How leading by `order` (null: the bidder's usual play) does over `deals`. */
export function tryPlan(
  view: SeatView,
  k: Knowledge,
  deals: readonly PlanDeal[],
  order: readonly Tile[] | null,
): PlanResult {
  const side = k.rules.seatRing.sideOf(k.me);
  let [made, points, total] = [0, 0, 0];
  for (const { deal, weight } of deals) {
    const end = quietly(() => playedOut(stateOf(view, deal), k.me, order));
    const result = end.result;
    if (result === null) continue;
    total += weight;
    if (result.outcome === "made") made += weight;
    points += weight * ((result.points as readonly number[])[side] ?? 0);
  }
  return total <= 0 ? { made: 0, points: 0 } : { made: made / total, points: points / total };
}

/**
 * Whether `a` did better than `b`: made the bid more often by more than `margin`, or as often with more points.
 */
export function better(a: PlanResult, b: PlanResult, margin = 0.01): boolean {
  if (a.made > b.made + margin) return true;
  return Math.abs(a.made - b.made) <= margin && a.points > b.points + 0.5;
}

/**
 * How much more often a plan must make the bid, played out, for a Tennessee 51 bidder to take it. Not in play: over
 * the same 4,000 hands the plans made 8 fewer bids than the bidder's own lead reading at 1%, and 5 fewer at this, so
 * Tennessee 51 keeps its reading (lead-read.ts); Texas Moon's bidder takes them (moon/plan-lead.ts: 8 more in 2,000).
 */
export const PLAN_MARGIN = 0.05;

/** John's plans that fit `k`'s hand: the run-out once no trump is out, damage control while some are. */
function plansFor(k: Knowledge): LeadPlan[] {
  const trumpsOut = k.unseen.some((t) => isTrump(t, k.contract));
  const plan = trumpsOut ? damagePlan(k.hand, k.contract) : runOutPlan(k.hand, k.contract);
  return plan === null ? [] : [plan];
}

/** The bidder's lead by one of John's plans, when trying it out on `deals` beats its usual play; else null. */
export function planLead(view: SeatView, k: Knowledge, deals: readonly PlanDeal[]): Tile | null {
  if (k.me !== k.bidder || view.trick.length !== 0 || deals.length === 0) return null;
  const tried = plansFor(k);
  if (tried.length === 0) return null;
  const usual = tryPlan(view, k, deals, null);
  const scored = tried.map((plan) => ({ plan, result: tryPlan(view, k, deals, plan.order) }));
  const best = scored.find((s) => better(s.result, usual, PLAN_MARGIN));
  const first = best?.plan.order.find((t) => k.hand.includes(t));
  if (best === undefined || first === undefined) return null;
  if (noting()) notePlan(best.plan, first, best.result, usual);
  return first;
}

export function notePlan(plan: LeadPlan, first: Tile, result: PlanResult, usual: PlanResult): void {
  const why =
    plan.name === "run-out"
      ? "John's run-out: trumps, then doubles, the double over the off last, then the off"
      : "damage control: an opponent may hold more trumps, so doubles first to draw one out, then back in low";
  note(`Led ${tileWord(first)}: ${why}; played out, it makes ${percent(result.made)} against ${percent(usual.made)}`, {
    plan: plan.name,
    order: plan.order.map(tileWord),
    made: result.made,
    points: result.points,
    usualMade: usual.made,
    usualPoints: usual.points,
  });
}
