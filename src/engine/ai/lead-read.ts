// The Tennessee 51 bidder's lead, read from the table (John's off check, 2026-12-10). The bidder deals out the tiles
// it can't see many times, weighs each deal by how well it explains everyone's plays (play-fit.ts: opponents hold
// back count, team-mates give it and signal their doubles), and from those deals decides:
// - with trumps still out, whether an opponent likely holds one: if not, it stops pulling and leads an off, keeping
//   its trumps to get back in;
// - with no trumps out, it keeps its last trump and leads an off instead;
// - which off: the one that should net its side the most points on its trick, count won less count lost;
// - in no trumps, the order of its sure winners: its other doubles first (those that can't draw out a tile of an
//   off's suit before those that can), the winner in an off's own suit just before that off.
// It answers null where the old play's lead stands (play.ts).

import { skills } from "./character.ts";
import type { Contract, Play } from "../core/contract.ts";
import { isTrump, ledSuit, legalPlays, trickWinner } from "../core/contract.ts";
import { seedRng } from "../rng.ts";
import type { Seat } from "../seats.ts";
import { nextSeat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { countPoints, high, isDouble, low, tile } from "../tiles.ts";
import { opponentsOf } from "../t42/ruleset.ts";
import type { SeatView } from "../t42/view.ts";
import type { Deal } from "./deals.ts";
import { consistentDeals } from "./deals.ts";
import type { Knowledge } from "./knowledge.ts";
import { know, knowFrom, onMyTeam } from "./knowledge.ts";
import { readPlay, sureWinners, tablePlay } from "./play.ts";
import { playFitOf } from "./play-fit.ts";
import { lowest } from "./reading.ts";
import { seedOf } from "./view-seed.ts";
import { note, noting, percent, quietly, short, tileWord } from "./why.ts";

/** Deals drawn to weigh against the plays so far. */
export const DEAL_POOL = 240;
/** The best-fitting deals each decision is read from. */
export const READ_DEALS = 48;
/**
 * The bidder stops pulling trump when an opponent holds one in less than this share of the weighted deals. Over 960
 * deals of John's off check, 0.7 made more bids than 0.5 (61.8% against 60.7%): trumps kept to get back in are worth
 * more than the certainty.
 */
export const STOP_RISK = 0.7;

export interface Weighted {
  readonly deal: Deal;
  readonly weight: number;
}

/** The deals the bidder reads, each weighted by how well it explains the plays so far. */
function readDeals(view: SeatView, k: Knowledge): Weighted[] {
  const pool = consistentDeals(k, view, DEAL_POOL, seedRng(seedOf(view))).deals;
  const weighed = pool.map((deal) => ({ deal, weight: playFitOf(view, deal, readPlay(view.options)) }));
  return weighed.sort((a, b) => b.weight - a.weight).slice(0, READ_DEALS);
}

/** The share of `deals`' weight in which an opponent still holds a trump. */
export function trumpRisk(k: Knowledge, deals: readonly Weighted[]): number {
  const opponents = opponentsOf(k.rules, k.me);
  const total = deals.reduce((n, d) => n + d.weight, 0);
  if (total <= 0) return 1;
  const risky = deals.filter((d) => opponents.some((s) => (d.deal[s] ?? []).some((t) => isTrump(t, k.contract))));
  return risky.reduce((n, d) => n + d.weight, 0) / total;
}

/** The trick `off` leads in `deal`, every other seat playing as the bots do from its hand there. */
function trickIn(view: SeatView, k: Knowledge, deal: Deal, off: Tile): Play[] {
  const plays: Play[] = [{ seat: k.me, tile: off }];
  const { seatRing } = k.rules;
  const seen = { sittingOut: view.sittingOut, shown: [] };
  for (
    let s: Seat = nextSeat(seatRing, k.me, view.sittingOut);
    s !== k.me;
    s = nextSeat(seatRing, s, view.sittingOut)
  ) {
    const hand = deal[s] ?? [];
    const legal = legalPlays(hand, off, k.contract, { forceTrumpDouble: false });
    if (legal.length === 0) break;
    const counts = view.handCounts.map(() => 0);
    const them = knowFrom(
      { seat: s, hand, handCounts: counts, contract: k.contract, high: view.high, tricks: view.tricks, trick: plays },
      k.rules,
      seen,
    );
    plays.push({
      seat: s,
      tile: legal.length === 1 ? (legal[0] ?? off) : quietly(() => tablePlay(view.options).choose(them, legal)),
    });
  }
  return plays;
}

/** What leading `off` should net the bidder's side on its trick over `deals`: count won less count lost. */
export function offWorth(view: SeatView, k: Knowledge, deals: readonly Weighted[], off: Tile): number {
  const total = deals.reduce((n, d) => n + d.weight, 0);
  if (total <= 0) return 0;
  let worth = 0;
  for (const { deal, weight } of deals) {
    const plays = trickIn(view, k, deal, off);
    const points = 1 + plays.reduce((n, p) => n + countPoints(p.tile), 0);
    worth += weight * (onMyTeam(k, trickWinner(plays, k.contract).seat) ? points : -points);
  }
  return worth / total;
}

function bestOff(view: SeatView, k: Knowledge, deals: readonly Weighted[], offs: readonly Tile[]): Tile | null {
  if (offs.length <= 1) return offs[0] ?? null;
  return lowest(offs, (t) => -offWorth(view, k, deals, t));
}

/** Could leading `double` draw out a tile of an off's suit (that tile neither gone nor in the bidder's hand)? */
function couldDrawOut(k: Knowledge, double: Tile, offs: readonly Tile[]): boolean {
  const pip = high(double);
  return offs.some((off) => {
    const suit = high(off);
    if (suit === pip) return false;
    const drawn = tile(suit, pip);
    return !k.played.has(drawn) && !k.hand.includes(drawn);
  });
}

/** John's no-trump order for the bidder's sure winners, or null when it has none. */
function noTrumpWinner(k: Knowledge, winners: readonly Tile[], offs: readonly Tile[]): Tile | null {
  if (winners.length === 0) return null;
  const offSuits = new Set(offs.map((t) => ledSuit(t, k.contract)));
  const free = winners.filter((t) => !offSuits.has(ledSuit(t, k.contract)));
  const order = (t: Tile): number => (isDouble(t) && couldDrawOut(k, t, offs) ? 100 : 0) + high(t) * 10 + low(t);
  return lowest(free.length > 0 ? free : winners, order);
}

function trumpLead(view: SeatView, k: Knowledge, c: Contract): Tile | null {
  const trumps = k.hand.filter((t) => isTrump(t, c));
  const offs = k.hand.filter((t) => !isTrump(t, c));
  if (trumps.length === 0 || offs.length === 0) return null;
  const trumpsOut = k.unseen.filter((t) => isTrump(t, c)).length;
  if (trumpsOut === 0 && trumps.length > 1) return null;
  const deals = readDeals(view, k);
  noteBeliefs(view, k, deals);
  const risk = trumpsOut > 0 ? trumpRisk(k, deals) : 0;
  if (risk >= STOP_RISK) return null;
  const off = bestOff(view, k, deals, offs);
  return off === null ? null : offIfAffordable(view, k, deals, { off, offs, risk, trumpsOut });
}

/** The off the bidder leads keeping its trumps, and how it chose: its offs, the trump risk and the trumps out. */
interface OffChoice {
  readonly off: Tile;
  readonly offs: readonly Tile[];
  readonly risk: number;
  readonly trumpsOut: number;
}

/** The off, unless the bidder holds its last trump and can't afford to lose the off's trick (then null). */
function offIfAffordable(view: SeatView, k: Knowledge, deals: readonly Weighted[], c: OffChoice): Tile | null {
  if (c.trumpsOut === 0 && skills().trump >= 8 && !canLose(view, k, deals, c.off)) {
    note(`Kept the lead: losing the ${tileWord(c.off)}'s trick could cost the bid`);
    return null;
  }
  if (noting()) {
    const why =
      c.trumpsOut > 0
        ? `no opponent likely holds a trump (${percent(c.risk)}), so it stops pulling and keeps its trumps to get back in`
        : "no trumps are out, so it keeps its last trump to get back in";
    note(`Led ${tileWord(c.off)}: ${why}; of its offs this one should net the most count`, {
      opponentTrumpRisk: short(c.risk),
      offs: c.offs.map((t) => ({ off: tileWord(t), nets: short(offWorth(view, k, deals, t)) })),
    });
  }
  return c.off;
}

/** Of the read deals, at least this share must leave the bid makeable after losing the off's trick. */
export const AFFORD = 0.75;

/**
 * Whether the bidder can afford to lose the trick `off` leads (John, 2026-12-14: "he should only come back in if he
 * can afford to lose that trick"): in at least AFFORD of the read deals, the bid can still be made with that trick and
 * its count gone to the other side, besides what the other side has taken already.
 */
export function canLose(view: SeatView, k: Knowledge, deals: readonly Weighted[], off: Tile): boolean {
  const bid = view.high?.bid ?? null;
  const total = deals.reduce((n, d) => n + d.weight, 0);
  if (bid === null || total <= 0) return true;
  const all = k.rules.tiles.reduce((n, t) => n + countPoints(t), 0) + view.tricks.length + k.hand.length;
  const theirs = view.tricks
    .filter((t) => !onMyTeam(k, t.winner))
    .reduce((n, t) => n + 1 + t.plays.reduce((m, p) => m + countPoints(p.tile), 0), 0);
  let fine = 0;
  for (const { deal, weight } of deals) {
    const plays = trickIn(view, k, deal, off);
    const lost = onMyTeam(k, trickWinner(plays, k.contract).seat)
      ? 0
      : 1 + plays.reduce((n, p) => n + countPoints(p.tile), 0);
    if (theirs + lost <= all - bid.points) fine += weight;
  }
  return fine / total >= AFFORD;
}

/** The least share of the read deals that makes the bidder say it believes a team-mate holds a double. */
export const BELIEVE = 0.6;

/** The team-mates who threw off on one of the bidder's trump leads this hand: those who could have signalled. */
function signallers(view: SeatView, k: Knowledge): Seat[] {
  const seats = new Set<Seat>();
  for (const trick of view.tricks) {
    const [lead, ...rest] = trick.plays;
    if (lead?.seat !== k.me || !isTrump(lead.tile, k.contract)) continue;
    for (const p of rest) if (onMyTeam(k, p.seat) && !isTrump(p.tile, k.contract)) seats.add(p.seat);
  }
  return [...seats];
}

/**
 * What the bidder believes its team-mates' signals told it (John, 2026-12-14; R-087): each unseen double held by a
 * team-mate who threw off on its trump lead in at least BELIEVE of the read deals. Only noted, for the game's log,
 * where the end of the hand says whether it was right (host/history.ts).
 */
export function noteBeliefs(view: SeatView, k: Knowledge, deals: readonly Weighted[]): void {
  if (!noting() || view.tricks.length === 0) return;
  const total = deals.reduce((n, d) => n + d.weight, 0);
  if (total <= 0) return;
  const doubles = k.unseen.filter(isDouble);
  for (const seat of signallers(view, k)) {
    for (const d of doubles) {
      const chance = deals.filter((x) => (x.deal[seat] ?? []).includes(d)).reduce((n, x) => n + x.weight, 0) / total;
      if (chance < BELIEVE) continue;
      note(
        `Based on P${seat + 1}'s dominoes played, I believe P${seat + 1} might have the ${tileWord(d)} (${percent(chance)})`,
        {
          belief: { seat, double: d, chance: short(chance) },
        },
      );
    }
  }
}

/** The bidder's lead read from the table, or null where the old play's lead stands. */
export function readLead(view: SeatView): Tile | null {
  if (view.contract === null || view.trick.length !== 0) return null;
  const k = know(view);
  if (k.me !== k.bidder) return null;
  const c = k.contract;
  if (c.kind === "pip") return trumpLead(view, k, c);
  if (c.kind !== "noTrump") return null;
  const winners = sureWinners(k, k.hand);
  const offs = k.hand.filter((t) => !winners.includes(t));
  const winner = noTrumpWinner(k, winners, offs);
  if (winner !== null) {
    note(`Led ${tileWord(winner)}: in no trump, its sure winners first, in John's order`);
    return winner;
  }
  const off = bestOff(view, k, readDeals(view, k), offs);
  if (off !== null) note(`Led ${tileWord(off)}: no sure winner left; of its offs this one should net the most count`);
  return off;
}
