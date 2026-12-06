// Play by sampling and solving (R-042 stage 2), for Texas 42's trump
// hands (points bids and mark bids, as bidder, partner or defender): deal the tiles this seat can't see in every way
// consistent with what it knows (deals.ts), solve each deal with every hand open (search/solver.ts) for the contract
// (the bidding side making its bid), and play the tile that makes it, or sets it, in the most deals. Tiles equally
// good on the deals are told apart by the old play (play.ts), which keeps cheap tiles and feeds count to partner.
// Defending a bid of every trick (84 and up), the deals are weighed by how likely the bidder is to hold his hand in
// each (off-guard.ts: never one he could lay down), and ties go to guarding his likely off, not to count.
//
// The deals are seeded from the view, so the same view always gets the same move. The work per decision is one budget
// of search nodes: deals are solved in turn until it runs out, and a deal it cuts short is left out, never guessed.

import { isTrump } from "../core/contract.ts";
import type { Seed } from "../rng.ts";
import { seedRng } from "../rng.ts";
import type { Seat } from "../seats.ts";
import { nextSeat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import type { Action } from "../t42/state.ts";
import { rulesetOf } from "../t42/rulesets.ts";
import type { SeatView } from "../t42/view.ts";
import type { Deal } from "./deals.ts";
import { consistentDeals } from "./deals.ts";
import type { Knowledge } from "./knowledge.ts";
import { couldHold, know, onMyTeam, weBid } from "./knowledge.ts";
import { bidderHandWeight, bidderLead, decoyChoice, guardChoice, suspectSuits, unblockChoice } from "./off-guard.ts";
import { callsForDouble, trumpPlay } from "./play.ts";
import type { Objective } from "./search/objective.ts";
import type { Position } from "./search/position.ts";
import { CompiledRules } from "./search/rules.ts";
import type { MoveAnswer, Solved } from "./search/solver.ts";
import { solveMoves } from "./search/solver.ts";

/** Search nodes one decision may use, over all its deals: about 25 ms in Node on the reference machine. */
export const NODE_BUDGET = 40_000;
/** The most deals a decision samples; when no more deals are consistent, it solves each of them once. */
export const MOST_DEALS = 32;
/**
 * Defending a bid of every trick, a decision gets four times both (John, 2026-12-05): it guards the bidder's off
 * better (on John's 2x hand the bidder swept 54.5% of 600 deals, against 58.2% at the usual size), and such bids are
 * rare, so the extra time is spent seldom.
 */
export const GUARDING_SCALE = 4;

/** What the bidding side plays for: its bid's points, or every trick for a mark bid on all the points (84). */
function objectiveOf(view: SeatView): Objective {
  const points = view.high?.bid?.points ?? 0;
  return points >= rulesetOf(view.game).allPoints ? { kind: "allTricks" } : { kind: "points", target: points };
}

/** A seed from everything the view shows this seat: its hand and the hand's public history. */
export function seedOf(view: SeatView): Seed {
  const text = JSON.stringify([view.seat, view.handNo, view.hand, view.bids, view.tricks, view.trick, view.marks]);
  const words = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b].map((basis) => {
    let hash = basis;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    return hash >>> 0;
  });
  return [words[0] ?? 0, words[1] ?? 0, words[2] ?? 0, words[3] ?? 0];
}

/** The position of `deal` for the solver, with the view's trick, score and call. */
function positionFor(view: SeatView, deal: Deal, doubleCalled: boolean): Position {
  const rules = rulesetOf(view.game);
  if (view.contract === null || view.high === null) throw new Error("a position needs a hand in play");
  return {
    seatRing: rules.seatRing,
    tiles: rules.tiles,
    contract: view.contract,
    hands: deal,
    trick: view.trick,
    leader: view.trick[0]?.seat ?? view.turn,
    sittingOut: view.sittingOut,
    bidder: view.high.seat,
    points: view.points,
    doubleCalled,
    callOpen: view.options.callForDouble && view.tricks.length === 0 && view.trick.length === 0,
  };
}

/** What every deal of one decision is solved with: the view, the contract's objective and its compiled rules. */
interface Solving {
  readonly view: SeatView;
  readonly objective: Objective;
  readonly rules: CompiledRules;
}

function solvingFor(view: SeatView): Solving {
  const { tiles } = rulesetOf(view.game);
  if (view.contract === null) throw new Error("solving needs a contract");
  return { view, objective: objectiveOf(view), rules: new CompiledRules(tiles, view.contract) };
}

/** Each legal move's answer in `deal`, with the double called or not. */
function solveDeal(solving: Solving, deal: Deal, doubleCalled: boolean, budget: number): Solved<MoveAnswer> {
  return solveMoves(positionFor(solving.view, deal, doubleCalled), solving.objective, budget, solving.rules);
}

/** The deals a decision looks at (`scale` times the usual number at most). */
function dealsFor(view: SeatView, k: Knowledge, scale = 1): readonly Deal[] {
  return consistentDeals(k, view, MOST_DEALS * scale, seedRng(seedOf(view))).deals;
}

/**
 * Runs `solve` on each deal in turn while the node budget (`scale` times the usual) lasts (it gets what is left and
 * answers the nodes it used, or null when that was not enough); returns how many deals it solved.
 */
function eachDeal(deals: readonly Deal[], solve: (deal: Deal, budget: number) => number | null, scale = 1): number {
  let budget = NODE_BUDGET * scale;
  let solved = 0;
  for (const deal of deals) {
    const used = solve(deal, budget);
    if (used === null) break;
    budget -= used;
    solved++;
  }
  return solved;
}

/** The tile the search picks, and how many deals it solved to pick it (0: it fell back on the old play). */
export interface SearchedTile {
  readonly tile: Tile;
  readonly deals: number;
}

/** The tiles the bidder led this hand. */
function bidderLeads(view: SeatView, k: Knowledge): Tile[] {
  const leads = view.tricks.map((t) => t.plays[0]);
  const now = view.trick[0];
  return [...leads, ...(now === undefined ? [] : [now])].flatMap((p) => (p?.seat === k.bidder ? [p.tile] : []));
}

/**
 * How much a deal counts: 1, except defending a bid of every trick, where it is how likely the bidder is to hold his
 * hand in it (off-guard.ts).
 */
function weigherFor(view: SeatView, k: Knowledge, solving: Solving): (deal: Deal) => number {
  if (weBid(k) || solving.objective.kind !== "allTricks") return () => 1;
  const led = bidderLeads(view, k);
  return (deal) => {
    const hidden = deal.flatMap((hand, seat) => (seat === k.bidder ? [] : hand));
    return bidderHandWeight(deal[k.bidder] ?? [], hidden, k.contract, led);
  };
}

/** The legal tile that makes the contract (or, defending, sets it) in the most deals, each deal by its weight. */
export function searchTile(view: SeatView, k: Knowledge, legal: readonly Tile[]): SearchedTile {
  const solving = solvingFor(view);
  const weigh = weigherFor(view, k, solving);
  const guarding = !weBid(k) && solving.objective.kind === "allTricks";
  const made = new Map<Tile, number>(legal.map((t) => [t, 0]));
  const bidderHands: { hand: readonly Tile[]; weight: number }[] = [];
  let counted = 0;
  const scale = guarding ? GUARDING_SCALE : 1;
  const solved = eachDeal(
    dealsFor(view, k, scale),
    (deal, budget) => {
      const weight = weigh(deal);
      // a deal that can't be (the bidder would have laid down) costs no search
      if (weight === 0) return 0;
      const answer = solveDeal(solving, deal, view.doubleCalled, budget);
      if (answer.moves.some((m) => m.makes === null)) return null;
      for (const m of answer.moves) if (m.makes === true) made.set(m.tile, (made.get(m.tile) ?? 0) + weight);
      bidderHands.push({ hand: deal[k.bidder] ?? [], weight });
      counted++;
      return answer.nodes;
    },
    scale,
  );
  if (counted === 0) return { tile: trumpPlay.choose(k, legal), deals: 0 };
  const score = (t: Tile): number => (weBid(k) ? 1 : -1) * (made.get(t) ?? 0);
  const top = Math.max(...legal.map(score));
  const best = legal.filter((t) => Math.abs(score(t) - top) < 1e-9);
  if (best.length === 1) return { tile: best[0] ?? legal[0] ?? "00", deals: solved };
  const tie = guarding ? guardChoice(k.hand, best, suspectSuits(bidderHands, k.contract), k.contract) : null;
  const decoying = weBid(k) && k.me !== k.bidder && solving.objective.kind === "allTricks";
  const partnerTie = decoying ? unblockChoice(decoyChoice(k.hand, best, k.contract), view.trick, k.contract) : best;
  return { tile: tie ?? trumpPlay.choose(k, partnerTie), deals: solved };
}

/** Whether the bidding side makes its bid in a deal after the lead, with the double called or not. */
function makesAfterLead(
  solving: Solving,
  deal: Deal,
  call: boolean,
  budget: number,
  biddersNext: boolean,
): { makes: boolean; nodes: number } | null {
  const answer = solveDeal(solving, deal, call, budget);
  if (answer.moves.some((m) => m.makes === null)) return null;
  const makes = biddersNext ? answer.moves.some((m) => m.makes === true) : answer.moves.every((m) => m.makes === true);
  return { makes, nodes: answer.nodes };
}

/** Call for the double when it makes the bid in more deals than not calling; on a tie, the old rule. */
function searchCall(view: SeatView, k: Knowledge): boolean {
  let withCall = 0;
  let without = 0;
  const solving = solvingFor(view);
  const biddersNext = onMyTeam(k, nextSeat(k.rules.seatRing, view.seat, view.sittingOut)) === weBid(k);
  eachDeal(dealsFor(view, k), (deal, budget) => {
    const called = makesAfterLead(solving, deal, true, budget, biddersNext);
    const plain = called === null ? null : makesAfterLead(solving, deal, false, budget - called.nodes, biddersNext);
    if (called === null || plain === null) return null;
    withCall += called.makes ? 1 : 0;
    without += plain.makes ? 1 : 0;
    return called.nodes + plain.nodes;
  });
  return withCall === without ? callsForDouble(view.hand, view.contract) : withCall > without;
}

/**
 * The searching bot's move in a Texas 42 trump hand; null where it doesn't play (another game, a Nello, or not this
 * seat's turn to play), so the caller can fall back on the old play.
 */
export function searchPlay(view: SeatView): Action | null {
  if (view.game !== "t42" || view.phase !== "play" || view.contract === null || view.contract.kind === "nello")
    return null;
  const k = know(view);
  if (view.legal.some((a) => a.type === "callDouble")) return { type: "callDouble", call: searchCall(view, k) };
  if (view.legal.some((a) => a.type === "layDown")) return { type: "layDown" };
  const tiles = view.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  if (tiles.length === 0) return null;
  if (tiles.length === 1) return { type: "play", tile: tiles[0] ?? "00" };
  // bidding every trick, the bidder leads John's way (off-guard.ts), not by the search
  if (k.me === k.bidder && view.trick.length === 0 && objectiveOf(view).kind === "allTricks") {
    const opponents = ([0, 1, 2, 3] as const).filter((s: Seat) => !onMyTeam(k, s));
    const mayTrump = k.unseen.some((t) => isTrump(t, k.contract) && opponents.some((s) => couldHold(k, s, t)));
    return { type: "play", tile: bidderLead(tiles, k.unseen, mayTrump, k.contract) };
  }
  return { type: "play", tile: searchTile(view, k, tiles).tile };
}
