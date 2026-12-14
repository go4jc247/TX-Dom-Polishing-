// Texas 42's bids by expected marks (R-042 stage 3). Each hand's chance of making every bid comes from chances.ts. To
// weigh a bid against passing, the bot deals the tiles it can't see to the other seats many times, keeps the deals
// that fit the auction so far (a seat that passed had no bid worth making; a seat that bid had a chance at its bid),
// and plays the rest of the auction out in each: every seat still to speak bids the next level up when its own hand
// gives it an even chance or better. The marks that follow (made or set, by whichever side ends up holding the bid)
// are averaged over the deals (marks count up to what a side still needs to win the game), and the bot takes the bid,
// or the pass, worth most to its team. So it opens and competes when the hand is worth it, raises when the higher
// level is nearly as safe and shuts out the other side, bids 84 on a hand that takes every trick, and Nello on a hand
// that loses them all. Its partner's bid it counts on making at least half the time, and it bids over it only on a
// hand that makes its own bid with confidence (R-050). Seeded from the view: no clock, no Math.random.

import type { Contract } from "../core/contract.ts";
import { trumpContracts } from "../core/contract.ts";
import type { RngState } from "../rng.ts";
import { seedRng, shuffle } from "../rng.ts";
import type { Seat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { nextSeat } from "../seats.ts";
import type { Bid } from "../t42/bidding.ts";
import { nelloChoices } from "../t42/bidding.ts";
import { followMeChoices } from "../t42/options.ts";
import { T42 } from "../t42/ruleset.ts";
import type { SeatView } from "../t42/view.ts";
import type { ChanceModel, PartnerSaid } from "./chances.ts";
import { bestChances, chancesWith } from "./chances.ts";
import { maskOf } from "./hand-features.ts";
import { seedOf } from "./view-seed.ts";
import { bidWord, contractWord, note, noting, percent, short } from "./why.ts";

/** Deals of the unseen tiles each bid decision weighs. */
export const AUCTION_DEALS = 96;
/** A seat bids when its hand makes the bid at least this often: an even chance is worth a mark either way. */
const EVEN = 0.5;
/**
 * A bot bids over its partner's standing bid only when its own hand makes the new bid at least this often (R-050): the
 * partner's bid is the team's, and taking it away on a gamble costs the team more than letting the partner play.
 */
const CONFIDENT = 0.7;

/** A hand's chance of making each points level (index 0 = 30, last = 42 and every trick), and a Nello. */
export interface Outlook {
  readonly points: readonly number[];
  readonly nello: number;
}

/** The contracts a hand may name for a points bid, and the Nellos the table plays. */
export interface Choices {
  readonly trumps: readonly Contract[];
  readonly nellos: readonly Contract[];
}

export function choicesOf(view: Pick<SeatView, "options">): Choices {
  return { trumps: trumpContracts(T42.pips, followMeChoices(view.options)), nellos: nelloChoices(view.options) };
}

/** A hand's outlook from its tiles (as a mask, hand-features.ts). */
export function outlookOf(
  model: ChanceModel,
  hand: number,
  choices: Choices,
  partner: PartnerSaid,
  playOut = false,
): Outlook {
  const points = bestChances(model, hand, choices.trumps, partner, playOut);
  return { points, nello: bestChances(model, hand, choices.nellos, partner)[0] ?? 0 };
}

/** The chance `outlook` gives of making `bid`. */
export function chanceOf(outlook: Outlook, bid: Bid): number {
  if (bid.nello) return outlook.nello;
  const level = Math.min(bid.points, T42.allPoints) - T42.minBid;
  return outlook.points[level] ?? 0;
}

/** The lowest points bid over `high` (one more mark once marks are bid), as a seat still to speak would bid it. */
function nextBid(high: Bid | null): Bid {
  if (high === null) return { points: T42.minBid, marks: 1, nello: false };
  if (high.marks === 1 && high.points < T42.allPoints) return { points: high.points + 1, marks: 1, nello: false };
  return { points: T42.allPoints, marks: high.marks + 1, nello: false };
}

interface Standing {
  readonly seat: Seat;
  readonly bid: Bid;
}

/** One deal of the other hands: each other seat's outlook. */
type Deal = ReadonlyMap<Seat, Outlook>;

/**
 * How well a deal fits what each seat that has spoken did, as the weight it gets: a seat that bid is as likely to
 * hold its hand as the hand is to make the bid, and a seat that passed as likely as the hand is to miss the next one.
 * A weight rather than a yes or no, so a rare bid (a Nello) still finds the few deals that fit it.
 */
function fitOf(view: SeatView, deal: Deal): number {
  let high: Bid | null = null;
  let weight = 1;
  for (const entry of view.bids) {
    const outlook = deal.get(entry.seat);
    if (outlook !== undefined) {
      weight *= entry.bid === null ? 1 - chanceOf(outlook, nextBid(high)) : chanceOf(outlook, entry.bid);
    }
    if (entry.bid !== null) high = entry.bid;
  }
  return weight;
}

/** How well one seat's dealt `hand` fits its auction entry, the bid standing before it being `high`. */
function entryFit(
  model: ChanceModel,
  view: SeatView,
  entry: { readonly seat: Seat; readonly bid: Bid | null },
  high: Bid | null,
  hand: readonly Tile[],
): number {
  const choices = choicesOf(view);
  if (entry.bid === null) return 1 - chanceOf(outlookOf(model, maskOf(hand), choices, "nothing"), nextBid(high));
  if (entry.seat === view.high?.seat && view.contract !== null && !entry.bid.nello) {
    const level = Math.min(entry.bid.points, T42.allPoints) - T42.minBid;
    return chancesWith(model, hand, view.contract, "nothing")[level] ?? 0;
  }
  return chanceOf(outlookOf(model, maskOf(hand), choices, "nothing"), entry.bid);
}

/**
 * How well the seats' dealt `hands` fit the finished auction, for the searching bot's deals in play (R-062): fitOf's
 * weight, with the winning bidder judged on the contract it named. `view`'s own seat is not judged.
 */
export function auctionFitOf(model: ChanceModel, view: SeatView, hands: readonly (readonly Tile[])[]): number {
  let high: Bid | null = null;
  let weight = 1;
  for (const entry of view.bids) {
    if (entry.seat !== view.seat) weight *= entryFit(model, view, entry, high, hands[entry.seat] ?? []);
    if (entry.bid !== null) high = entry.bid;
  }
  return weight;
}

/** The seats still to speak after this one, in turn. */
function laterSeats(view: SeatView): Seat[] {
  const spoken = new Set(view.bids.map((b) => b.seat));
  const later: Seat[] = [];
  for (let s = nextSeat(T42.seatRing, view.seat); s !== view.seat; s = nextSeat(T42.seatRing, s))
    if (!spoken.has(s)) later.push(s);
  return later;
}

/** What one decision weighs: this seat's view and outlook, the seats still to speak, and the deals with their fit. */
interface Weighing {
  readonly view: SeatView;
  readonly mine: Outlook;
  readonly later: readonly Seat[];
  readonly deals: readonly Deal[];
  readonly fits: readonly number[];
}

/**
 * What `marks` are worth to the side that scores them (this seat's team or the other): no more than it still needs to
 * win the game, so near the end a bid isn't raised for marks that can't count.
 */
function worth(view: SeatView, ourTeam: boolean, marks: number): number {
  const team = T42.seatRing.sideOf(view.seat);
  const needed = view.options.marksToWin - (view.marks[ourTeam ? team : 1 - team] ?? 0);
  return Math.min(marks, Math.max(1, needed));
}

/**
 * The chance the seat holding the bid at the end of the auction makes it in `deal`. A partner holding it bid it on
 * their own hand, so it makes at least an even chance, however rarely the deals dealt them a hand for it (R-050: a
 * partner's 84 had been read as a random hand's chance of every trick).
 */
function holderChance(weighing: Weighing, deal: Deal, high: Standing): number {
  const { view, mine } = weighing;
  const holder = high.seat === view.seat ? mine : deal.get(high.seat);
  const dealt = holder === undefined ? 0 : chanceOf(holder, high.bid);
  return high.seat === partnerOf(view.seat) ? Math.max(dealt, EVEN) : dealt;
}

/** The marks this seat's team expects in `deal` when the auction stands at `standing` after its move. */
function marksAfter(weighing: Weighing, deal: Deal, standing: Standing | null): number {
  let high = standing;
  for (const seat of weighing.later) {
    const outlook = deal.get(seat);
    const bid = nextBid(high?.bid ?? null);
    if (outlook !== undefined && chanceOf(outlook, bid) >= EVEN) high = { seat, bid };
  }
  if (high === null) return 0;
  const { view } = weighing;
  const chance = holderChance(weighing, deal, high);
  const ours = T42.seatRing.sideOf(high.seat) === T42.seatRing.sideOf(view.seat);
  const made = worth(view, ours, high.bid.marks);
  const set = worth(view, !ours, high.bid.marks);
  const value = chance * made - (1 - chance) * set;
  return ours ? value : -value;
}

function expectedMarks(weighing: Weighing, standing: Standing | null): number {
  const { deals, fits } = weighing;
  const total = deals.reduce((sum, deal, d) => sum + (fits[d] ?? 0) * marksAfter(weighing, deal, standing), 0);
  const weight = fits.reduce((sum, w) => sum + w, 0);
  return weight > 0 ? total / weight : 0;
}

function dealsOf(view: SeatView, model: ChanceModel, choices: Choices): Deal[] {
  const unseen = T42.tiles.filter((t) => !view.hand.includes(t));
  const others = [1, 2, 3].map((n) => ((view.seat + n) % 4) as Seat);
  let rng: RngState = seedRng(seedOf(view));
  const deals: Deal[] = [];
  for (let d = 0; d < AUCTION_DEALS; d++) {
    const [tiles, after] = shuffle(unseen, rng);
    rng = after;
    deals.push(
      new Map(others.map((s, i) => [s, outlookOf(model, maskOf(tiles.slice(7 * i, 7 * i + 7)), choices, "nothing")])),
    );
  }
  return deals;
}

function partnerOf(seat: Seat): Seat {
  return ((seat + 2) % 4) as Seat;
}

/** What this seat's partner has done in the auction so far. */
export function partnerSaid(view: SeatView): PartnerSaid {
  const partner = partnerOf(view.seat);
  const entry = view.bids.find((b) => b.seat === partner);
  if (entry === undefined) return "nothing";
  return entry.bid === null ? "passed" : "bid";
}

/**
 * The bid with the best expected marks for this seat's team from `view`'s legal bids, or null when passing is worth
 * more. Ties go to passing, then to the lower bid.
 */
export function auctionBid(model: ChanceModel, view: SeatView): Bid | null {
  const choices = choicesOf(view);
  const deals = dealsOf(view, model, choices);
  const weighing: Weighing = {
    view,
    mine: outlookOf(model, maskOf(view.hand), choices, partnerSaid(view), true),
    later: laterSeats(view),
    deals,
    fits: deals.map((deal) => fitOf(view, deal)),
  };
  let chosen: Bid | null = null;
  const standing = view.high?.bid ? { seat: view.high.seat, bid: view.high.bid } : null;
  const passing = expectedMarks(weighing, standing);
  let most = passing;
  const overPartner = standing?.seat === partnerOf(view.seat);
  const weighed: { bid: string; marks: number; chance: number; skipped?: string }[] = [];
  for (const action of view.legal) {
    if (action.type !== "bid") continue;
    const chance = chanceOf(weighing.mine, action.bid);
    if (overPartner && chance < CONFIDENT) {
      weighed.push({ bid: bidWord(action.bid), marks: 0, chance: short(chance), skipped: "over partner" });
      continue;
    }
    const marks = expectedMarks(weighing, { seat: view.seat, bid: action.bid });
    weighed.push({ bid: bidWord(action.bid), marks: short(marks), chance: short(chance) });
    if (marks > most + 1e-9) {
      chosen = action.bid;
      most = marks;
    }
  }
  noteAuction(chosen, passing, most, { overPartner, partner: partnerSaid(view), deals: deals.length, weighed });
  return chosen;
}

/** Why the auction bid or passed: the expected marks of passing against the best bid (why.ts). */
function noteAuction(chosen: Bid | null, passing: number, most: number, detail: Record<string, unknown>): void {
  if (!noting()) return;
  const basic =
    chosen === null
      ? `Passed: no bid beats passing (${signedMarks(passing)} marks expected)`
      : `Bid ${bidWord(chosen)}: best expected marks (${signedMarks(most)}, passing ${signedMarks(passing)})`;
  note(basic, { passing: short(passing), ...detail });
}

function signedMarks(marks: number): string {
  return `${marks >= 0 ? "+" : ""}${marks.toFixed(2)}`;
}

/** The contract to name for the winning bid: the one most likely to make it. */
export function auctionContract(model: ChanceModel, view: SeatView, contracts: readonly Contract[]): Contract | null {
  const bid = view.high?.bid ?? null;
  if (bid === null) return null;
  const partner = partnerSaid(view);
  const level = Math.min(bid.points, T42.allPoints) - T42.minBid;
  let chosen: Contract | null = null;
  let most = -1;
  const weighed: { contract: string; chance: number }[] = [];
  for (const c of contracts) {
    const chances = chancesWith(model, view.hand, c, partner, true);
    const chance = (c.kind === "nello" ? chances[0] : chances[level]) ?? 0;
    weighed.push({ contract: contractWord(c), chance: short(chance) });
    if (chance > most) {
      chosen = c;
      most = chance;
    }
  }
  if (chosen !== null) noteContract(chosen, bid, most, { partner, weighed });
  return chosen;
}

/** Why the bidder named its contract (why.ts). */
function noteContract(chosen: Contract, bid: Bid, chance: number, detail: Record<string, unknown>): void {
  if (noting()) note(`Named ${contractWord(chosen)}: likeliest to make ${bidWord(bid)} (${percent(chance)})`, detail);
}
