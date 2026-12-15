// Play by sampling and solving (R-042 stage 2), for Texas 42's trump
// hands (points bids and mark bids, as bidder, partner or defender): deal the tiles this seat can't see in every way
// consistent with what it knows (deals.ts), solve each deal with every hand open (search/solver.ts) for the contract
// (the bidding side making its bid), and play the tile that makes it, or sets it, in the most deals. Tiles equally
// good on the deals are told apart by the old play (play.ts), which keeps cheap tiles and feeds count to partner.
//
// The deals are seeded from the view, so the same view always gets the same move. The work per decision is one budget
// of search nodes: deals are solved in turn until it runs out, and a deal it cuts short is left out, never guessed.
// The first two tricks of a hand get a far larger budget (R-059), since their deals are long and the opening lead
// matters most; and a search that solved too few deals never overrules the old play.
//
// Not every consistent deal is equally likely (R-062): a deal where the other seats' bids and plays make sense is more
// likely than one where they don't. So a decision draws a larger pool of consistent deals, weighs each by how well it
// fits the auction (auction.ts auctionFitOf: a passer's hand that would have bid is unlikely) and the plays so far
// (play-fit.ts: a seat that played what the old play would not have from its hand in the deal is less likely), and
// solves the deals drawn from the pool by weight. Measured in tx-dom-ref/scratch/r062: 55.4% of 2,000 games against
// the uniform deals.

import { skills } from "./character.ts";
import type { Contract } from "../core/contract.ts";
import { isTrump } from "../core/contract.ts";
import { next, seedRng } from "../rng.ts";
import type { Seat } from "../seats.ts";
import { nextSeat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import type { Action } from "../t42/state.ts";
import { rulesetOf } from "../t42/rulesets.ts";
import type { SeatView } from "../t42/view.ts";
import { auctionFitOf } from "./auction.ts";
import type { Deal } from "./deals.ts";
import { consistentDeals } from "./deals.ts";
import type { Knowledge } from "./knowledge.ts";
import { couldHold, know, onMyTeam, weBid } from "./knowledge.ts";
import { bidderHandWeight, bidderLead, decoyChoice, guardChoice, suspectSuits, unblockChoice } from "./off-guard.ts";
import { callsForDouble, readPlay, tablePlay, trumpPlay } from "./play.ts";
import { playFitOf } from "./play-fit.ts";
import type { Objective } from "./search/objective.ts";
import type { Position } from "./search/position.ts";
import { CompiledRules } from "./search/rules.ts";
import type { MoveAnswer, Solved } from "./search/solver.ts";
import { solveMoves } from "./search/solver.ts";
import { T42_CHANCES } from "./t42/chance-model.ts";
import { seedOf } from "./view-seed.ts";
import { note, noting, percent, short, tileWord } from "./why.ts";
import type { Weighted as ReadDeal } from "./lead-read.ts";
import { canLose, noteBeliefs } from "./lead-read.ts";
import { runOutPlan } from "./plan-lead.ts";

/** The deals a search solved, and their total weight. */
interface SolvedDeals {
  readonly deals: number;
  readonly weight: number;
}

/** Search nodes one decision may use, over all its deals: about 25 ms in Node on the reference machine. */
export const NODE_BUDGET = 40_000;
/**
 * Search nodes for a decision in the first two tricks of a hand (R-059): enough to solve all of its deals in about 199
 * decisions in 200 (measured over 3,200 decisions in tx-dom-ref/scratch/r059); an opening lead takes about 200 ms.
 */
export const FIRST_TRICKS_BUDGET = 3_000_000;
/** The most deals a decision samples; when no more deals are consistent, it solves each of them once. */
export const MOST_DEALS = 32;
/** The fewest solved deals that may overrule the old play, or every deal there is when there are fewer (R-059). */
export const MIN_SOLVED_DEALS = 8;
/** How many times more of its pool a decision defending a bid of every trick solves, with more search (John, 2026-12-05). */
export const GUARDING_SCALE = 4;

/** The node budget for `view`'s decision: the larger one in the hand's first two tricks. */
export function budgetOf(view: SeatView): number {
  const scale = Math.min(1, (skills().look / 10) ** 2);
  return Math.max(200, Math.round((view.tricks.length < 2 ? FIRST_TRICKS_BUDGET : NODE_BUDGET) * scale));
}

/** What the bidding side plays for: its bid's points, or every trick for a mark bid on all the points (84). */
function objectiveOf(view: SeatView): Objective {
  const points = view.high?.bid?.points ?? 0;
  return points >= rulesetOf(view.game).allPoints ? { kind: "allTricks" } : { kind: "points", target: points };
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

/** The deals drawn for one decision (consistent with what the seat knows) before their fit picks the ones solved. */
export const DEAL_POOL = 256;

/** Each seat's tiles as dealt: its tiles in `deal` and the tiles it has played. */
function dealtHands(view: SeatView, deal: Deal): Tile[][] {
  const hands = deal.map((h) => [...h]);
  for (const t of view.tricks) for (const p of t.plays) hands[p.seat]?.push(p.tile);
  for (const p of view.trick) hands[p.seat]?.push(p.tile);
  return hands;
}

/** How likely `deal` is (R-062): how well it fits the auction, times how well it fits the plays so far. */
function fitOfDeal(view: SeatView, deal: Deal): number {
  if (skills().read <= 3) return 1;
  if (skills().read <= 6) return auctionFitOf(T42_CHANCES, view, dealtHands(view, deal));
  return auctionFitOf(T42_CHANCES, view, dealtHands(view, deal)) * playFitOf(view, deal, readPlay(view.options));
}

/** One deal to solve and how much its answer counts. */
interface Weighted {
  readonly deal: Deal;
  readonly weight: number;
}

/**
 * `count` deals drawn from `pool` in proportion to `fits` (systematic resampling: evenly spaced points through the
 * running total of the fits, from one random start); a deal drawn n times is solved once and counts n.
 */
function resample(pool: readonly Deal[], fits: readonly number[], total: number, r: number, count: number): Weighted[] {
  const step = total / count;
  let point = (r / 2 ** 32) * step;
  const hits = new Map<number, number>();
  let sum = 0;
  for (let i = 0; i < pool.length && point < total; i++) {
    sum += fits[i] ?? 0;
    for (; point < sum; point += step) hits.set(i, (hits.get(i) ?? 0) + 1);
  }
  return [...hits].map(([i, n]) => ({ deal: pool[i] ?? [], weight: n }));
}

/**
 * The deals a decision solves, each with its weight: DEAL_POOL deals consistent with what the seat knows, each
 * weighted by how likely the auction and the plays make it, and MOST_DEALS drawn from them by weight (or every one,
 * weighted, when there are no more than that).
 */
function dealsFor(view: SeatView, k: Knowledge, scale = 1): readonly Weighted[] {
  const rng = seedRng(seedOf(view));
  const pool = consistentDeals(k, view, DEAL_POOL, rng).deals;
  const fits = pool.map((d) => fitOfDeal(view, d));
  const total = fits.reduce((s, w) => s + w, 0);
  const most = MOST_DEALS * scale;
  if (total <= 0) return pool.slice(0, most).map((deal) => ({ deal, weight: 1 }));
  if (pool.length <= most) return pool.map((deal, i) => ({ deal, weight: (fits[i] ?? 0) / total }));
  return resample(pool, fits, total, next(rng)[0], most);
}

/**
 * Runs `solve` on each of `view`'s deals in turn while its node budget lasts (it gets what is left and answers the
 * nodes it used, or null when that was not enough); returns how many deals it solved, or 0 when that is too few to
 * trust (fewer than MIN_SOLVED_DEALS, or than the deals there are).
 */
function eachDeal(
  view: SeatView,
  k: Knowledge,
  solve: (deal: Deal, budget: number, weight: number) => number | null,
  scale = 1,
): number {
  const deals = dealsFor(view, k, scale);
  // defending an 84 searches harder, but never past the first tricks' large budget
  let budget = scale > 1 ? Math.max(budgetOf(view), NODE_BUDGET * scale) : budgetOf(view);
  let solved = 0;
  for (const { deal, weight } of deals) {
    const used = solve(deal, budget, weight);
    if (used === null) break;
    budget -= used;
    solved++;
  }
  return solved < Math.min(MIN_SOLVED_DEALS, deals.length) ? 0 : solved;
}

/** The tile the search picks, and how many deals it solved to pick it (0: too few, so it fell back on the old play). */
export interface SearchedTile {
  readonly tile: Tile;
  readonly deals: number;
}

/** The legal tile that makes the contract (or, defending, sets it) in the most deals. */
export function searchTile(view: SeatView, k: Knowledge, legal: readonly Tile[]): SearchedTile {
  const solving = solvingFor(view);
  const weigh = weigherFor(view, k, solving);
  const guarding = !weBid(k) && solving.objective.kind === "allTricks";
  const made = new Map<Tile, number>(legal.map((t) => [t, 0]));
  const bidderHands: { hand: readonly Tile[]; weight: number }[] = [];
  const read: ReadDeal[] = [];
  let weightTotal = 0;
  const solved = eachDeal(
    view,
    k,
    (deal, budget, fit) => {
      const weight = fit * weigh(deal);
      // a deal that can't be (the bidder would have laid down) costs no search
      if (weight === 0) return 0;
      const answer = solveDeal(solving, deal, view.doubleCalled, budget);
      if (answer.moves.some((m) => m.makes === null)) return null;
      for (const m of answer.moves) if (m.makes === true) made.set(m.tile, (made.get(m.tile) ?? 0) + weight);
      weightTotal += weight;
      if (k.me === k.bidder && view.trick.length === 0) read.push({ deal, weight });
      bidderHands.push({ hand: deal[k.bidder] ?? [], weight });
      return answer.nodes;
    },
    guarding ? GUARDING_SCALE : 1,
  );
  if (solved === 0 || bidderHands.length === 0) {
    note("No deal could be solved in time: played by the plain rules", { deals: 0 });
    return { tile: trumpPlay.choose(k, legal), deals: 0 };
  }
  const score = (t: Tile): number => (weBid(k) ? 1 : -1) * (made.get(t) ?? 0);
  const top = Math.max(...legal.map(score));
  const best = legal.filter((t) => Math.abs(score(t) - top) < 1e-9);
  if (noting()) noteSearch(k, made, best, { deals: solved, weight: weightTotal });
  // The bidder's read of its partner's signals, for the game's log (R-087).
  if (read.length > 0) noteBeliefs(view, k, read);
  const tile = breakTie(view, k, best, guarding, bidderHands);
  return { tile: lastTrumpRule(view, k, tile, read), deals: solved };
}

/**
 * John's rule, as in Tennessee 51 (R-097): holding its last trump with none out, the bidder gives up the lead with an
 * off only when it can afford to lose that trick (lead-read.ts's canLose, on the deals the search read); otherwise it
 * leads the trump.
 */
function lastTrumpRule(view: SeatView, k: Knowledge, tile: Tile, read: readonly ReadDeal[]): Tile {
  const c = k.contract;
  // A character weaker at trumps (R-098) doesn't know the rule.
  if (skills().trump < 8 || k.me !== k.bidder || view.trick.length > 0 || read.length === 0) return tile;
  if (c.kind !== "pip" || isTrump(tile, c)) return tile;
  const trump = lastTrump(k, c);
  if (trump === null || canLose(view, k, read, tile)) return tile;
  note(`Kept the lead: losing the ${tileWord(tile)}'s trick could cost the bid`);
  return trump;
}

/** The bidder's one trump left, when no other trump is out; else null. */
function lastTrump(k: Knowledge, c: Contract): Tile | null {
  const trumps = k.hand.filter((t) => isTrump(t, c));
  const [trump] = trumps;
  return trumps.length === 1 && trump !== undefined && !k.unseen.some((t) => isTrump(t, c)) ? trump : null;
}

/** Why the search played its tile: in what share of the sampled deals each tile makes (defending, sets) the bid. */
function noteSearch(k: Knowledge, made: ReadonlyMap<Tile, number>, best: readonly Tile[], solved: SolvedDeals): void {
  const mine = weBid(k);
  const share = (t: Tile): number => {
    const making = (made.get(t) ?? 0) / Math.max(solved.weight, 1e-9);
    return mine ? making : 1 - making;
  };
  const tiles = [...made.keys()].map((t) => ({ tile: tileWord(t), chance: short(share(t)) }));
  tiles.sort((a, b) => b.chance - a.chance);
  const [first] = best;
  const goal = mine ? "makes the bid" : "sets the bid";
  const tie = best.length > 1 ? ` (${best.length} tie; the rules of play broke it)` : "";
  const basic =
    first === undefined
      ? "Searched the deals"
      : `${tileWord(first)} ${goal} in ${percent(share(first))} of ${solved.deals} likely deals${tie}`;
  note(basic, { deals: solved.deals, side: mine ? "bidding" : "defending", best: best.map(tileWord), tiles });
}

/**
 * The tile played of `best` (tiles that make or set the bid equally often): defending every trick, the guard of the
 * likely off; the bidder's partner on every trick, his decoy and lowest tiles; anyone else, the old play.
 */
function breakTie(
  view: SeatView,
  k: Knowledge,
  best: readonly Tile[],
  guarding: boolean,
  bidderHands: readonly { hand: readonly Tile[]; weight: number }[],
): Tile {
  const [only] = best;
  if (best.length === 1 && only !== undefined) return only;
  if (guarding) {
    const guard = guardChoice(k.hand, best, suspectSuits(bidderHands, k.contract), k.contract);
    if (guard !== null) return guard;
  }
  const next = runOutTie(view, k, best);
  if (next !== undefined) return next;
  const decoying = weBid(k) && k.me !== k.bidder && objectiveOf(view).kind === "allTricks";
  // Of tiles the search finds equally good, the bidder's partner throws the one that signals a double, when the
  // table's bots signal (R-087): a signal that costs nothing the search can see.
  if (!decoying) return tablePlay(view.options).choose(k, best);
  return trumpPlay.choose(k, unblockChoice(decoyChoice(k.hand, best, k.contract), view.trick, k.contract));
}

/**
 * John's run-out (R-088): the bidder holding the last trumps, doubles and a covered off leads in that order, of the
 * tiles the search finds equally good.
 */
function runOutTie(view: SeatView, k: Knowledge, best: readonly Tile[]): Tile | undefined {
  if (k.me !== k.bidder || view.trick.length !== 0 || k.unseen.some((t) => isTrump(t, k.contract))) return undefined;
  return runOutPlan(k.hand, k.contract)?.order.find((t) => best.includes(t));
}

/** The tile played of `tiles` (two or more legal): the bidder's sweep lead, or the search's choice. */
function chosenTile(view: SeatView, k: Knowledge, tiles: readonly Tile[]): Tile {
  const [only] = tiles;
  if (tiles.length === 1 && only !== undefined) {
    note(`${tileWord(only)}: the only tile it may play`);
    return only;
  }
  const sweep = sweepLead(view, k, tiles);
  if (sweep !== null) {
    note(`Led ${tileWord(sweep)}: bidding every trick, it leads by John's sweep order`, { hand: k.hand.map(tileWord) });
    return sweep;
  }
  return searchTile(view, k, tiles).tile;
}

/** Bidding every trick and on lead, the bidder leads John's way (off-guard.ts) rather than by the search; else null. */
function sweepLead(view: SeatView, k: Knowledge, tiles: readonly Tile[]): Tile | null {
  if (k.me !== k.bidder || view.trick.length > 0 || objectiveOf(view).kind !== "allTricks") return null;
  const opponents = ([0, 1, 2, 3] as const).filter((s: Seat) => !onMyTeam(k, s));
  const mayTrump = k.unseen.some((t) => isTrump(t, k.contract) && opponents.some((s) => couldHold(k, s, t)));
  return bidderLead(tiles, k.unseen, mayTrump, k.contract);
}

/** The tiles the bidder led this hand. */
function bidderLeads(view: SeatView, k: Knowledge): Tile[] {
  const leads = view.tricks.map((t) => t.plays[0]);
  const now = view.trick[0];
  return [...leads, ...(now === undefined ? [] : [now])].flatMap((p) => (p?.seat === k.bidder ? [p.tile] : []));
}

/**
 * How much a deal counts besides its fit: 1, except defending a bid of every trick, where it is how likely the bidder
 * is to hold his hand in it (off-guard.ts).
 */
function weigherFor(view: SeatView, k: Knowledge, solving: Solving): (deal: Deal) => number {
  if (weBid(k) || solving.objective.kind !== "allTricks") return () => 1;
  const led = bidderLeads(view, k);
  return (deal) => {
    const hidden = deal.flatMap((hand, seat) => (seat === k.bidder ? [] : hand));
    return bidderHandWeight(deal[k.bidder] ?? [], hidden, k.contract, led);
  };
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

/** Call for the double when it makes the bid in more deals than not calling; on a tie or too few deals, the old rule. */
function searchCall(view: SeatView, k: Knowledge): boolean {
  let withCall = 0;
  let without = 0;
  const solving = solvingFor(view);
  const biddersNext = onMyTeam(k, nextSeat(k.rules.seatRing, view.seat, view.sittingOut)) === weBid(k);
  const solved = eachDeal(view, k, (deal, budget, weight) => {
    const called = makesAfterLead(solving, deal, true, budget, biddersNext);
    const plain = called === null ? null : makesAfterLead(solving, deal, false, budget - called.nodes, biddersNext);
    if (called === null || plain === null) return null;
    withCall += called.makes ? weight : 0;
    without += plain.makes ? weight : 0;
    return called.nodes + plain.nodes;
  });
  const call = solved === 0 || withCall === without ? callsForDouble(view.hand, view.contract) : withCall > without;
  note(call ? "Called for the double: makes the bid in more deals" : "Did not call for the double", {
    deals: solved,
    withCall: short(withCall),
    without: short(without),
  });
  return call;
}

/**
 * The searching bot's move in a Texas 42 trump hand; null where it doesn't play (another game, a Nello, or not this
 * seat's turn to play), so the caller can fall back on the old play.
 */
export function searchPlay(view: SeatView): Action | null {
  if (skills().look <= 3) return null;
  if (view.game !== "t42" || view.phase !== "play" || view.contract === null || view.contract.kind === "nello")
    return null;
  // A lay-down may be offered out of turn (R-068), where there is nothing to search.
  const layDown = view.legal.find((a) => a.type === "layDown");
  if (layDown !== undefined) {
    note("Laid down: every trick left is sure");
    return layDown;
  }
  const k = know(view);
  if (view.legal.some((a) => a.type === "callDouble")) return { type: "callDouble", call: searchCall(view, k) };
  const tiles = view.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  if (tiles.length === 0) return null;
  return { type: "play", tile: chosenTile(view, k, tiles) };
}
