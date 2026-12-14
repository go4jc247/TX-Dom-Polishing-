// John's run-out and damage control for the Texas Moon bidder's lead while its bid is open (R-088; plan-lead.ts says
// what each plan is). "Especially Texas Moon": shooting the moon and finding one opponent holds more trumps than it
// can pull, the bidder stops pulling and leads its doubles, hoping that opponent trumps in. Each plan is played to the
// hand's end on deals of the hidden tiles that fit what the table has shown, by the bots, against the bidder's usual
// play; a plan is led only when it makes the bid more often, or as often and scores more.

import type { RngState } from "../../rng.ts";
import { seedRng } from "../../rng.ts";
import { applyMoon } from "../../moon/game.ts";
import type { MoonAction, MoonState } from "../../moon/state.ts";
import type { MoonView } from "../../moon/view.ts";
import { moonView } from "../../moon/view.ts";
import type { Seat } from "../../seats.ts";
import type { Tile } from "../../tiles.ts";
import { isTrump } from "../../core/contract.ts";
import { consistentDeals } from "../deals.ts";
import type { Knowledge } from "../knowledge.ts";
import type { LeadPlan, PlanResult } from "../plan-lead.ts";
import { better, damagePlan, notePlan, runOutPlan } from "../plan-lead.ts";
import { noting, quietly } from "../why.ts";

/** Deals of the hidden tiles each plan is played out on. */
export const PLAN_DEALS = 24;

/** A seed from what the bidder's view shows, so the same view always gets the same deals. */
function seedOf(view: MoonView): RngState {
  const text = JSON.stringify([view.seat, view.handNo, view.hand, view.tricks, view.trick, view.scores]);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return seedRng([hash >>> 0, 0x9e3779b9, view.handNo, view.tricks.length]);
}

/** The whole state of `view` with `deal`'s hands in it, the widow the tile no seat holds. */
function stateOf(view: MoonView, k: Knowledge, deal: readonly (readonly Tile[])[]): MoonState {
  const { seat, hand, handCounts, legal, widow, ...rest } = view;
  void handCounts;
  void legal;
  const hands = deal.map((h, s) => (s === seat ? hand : h));
  const held = new Set(hands.flat());
  const spare = widow ?? k.unseen.find((t) => !held.has(t)) ?? "00";
  return { ...rest, hands, widow: spare } as unknown as MoonState;
}

/** The move made next in `state`: the bidder's next planned lead where it can, else the bots' own. */
function nextAction(
  state: MoonState,
  bidder: Seat,
  order: readonly Tile[] | null,
  move: (v: MoonView) => MoonAction | null,
): MoonAction | undefined {
  const v = moonView(state, state.turn);
  const lead = state.turn === bidder && state.trick.length === 0;
  const planned = lead ? order?.find((t) => v.legal.some((a) => a.type === "play" && a.tile === t)) : undefined;
  return planned === undefined ? (move(v) ?? v.legal[0]) : { type: "play", tile: planned };
}

/** `state` played to the hand's end: the bidder leads by `order` where it can, everything else as the bots play. */
function playedOut(
  start: MoonState,
  bidder: Seat,
  order: readonly Tile[] | null,
  move: (v: MoonView) => MoonAction | null,
): MoonState {
  let state = start;
  for (let moves = 0; state.phase === "play" && moves < 48; moves++) {
    const action = nextAction(state, bidder, order, move);
    const applied = action === undefined ? null : applyMoon(state, state.turn, action);
    if (applied === null || !applied.ok) break;
    state = applied.state;
  }
  return state;
}

/** How leading by `order` (null: the usual play) does over `deals`: the share made and the bidder's score. */
function tried(
  view: MoonView,
  k: Knowledge,
  deals: readonly (readonly (readonly Tile[])[])[],
  order: readonly Tile[] | null,
  move: (v: MoonView) => MoonAction | null,
): PlanResult {
  let [made, points, total] = [0, 0, 0];
  for (const deal of deals) {
    const result = quietly(() => playedOut(stateOf(view, k, deal), k.me, order, move)).result;
    if (result === null) continue;
    total += 1;
    if (result.made) made += 1;
    points += result.scored[k.me] ?? 0;
  }
  return total === 0 ? { made: 0, points: 0 } : { made: made / total, points: points / total };
}

/**
 * The Texas Moon bidder's lead by one of John's plans, when playing it out does better than its usual play (`move`,
 * the bots' own play, passed in so this file needn't import it); else null.
 */
export function moonPlanLead(view: MoonView, k: Knowledge, move: (v: MoonView) => MoonAction | null): Tile | null {
  if (k.me !== k.bidder || view.trick.length !== 0) return null;
  const trumpsOut = k.unseen.some((t) => isTrump(t, k.contract));
  const plan: LeadPlan | null = trumpsOut ? damagePlan(k.hand, k.contract) : runOutPlan(k.hand, k.contract);
  if (plan === null) return null;
  const deals = consistentDeals(k, view, PLAN_DEALS, seedOf(view)).deals;
  if (deals.length === 0) return null;
  const usual = tried(view, k, deals, null, move);
  const result = tried(view, k, deals, plan.order, move);
  const first = plan.order.find((t) => k.hand.includes(t));
  if (!better(result, usual) || first === undefined) return null;
  if (noting()) notePlan(plan, first, result, usual);
  return first;
}
