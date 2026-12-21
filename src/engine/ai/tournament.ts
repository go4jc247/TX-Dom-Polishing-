// The bot tournament's mini games (R-099, John, 2026-12-15: "run games in the background when idle"), played by the
// bot characters (characters.ts) one move at a time, so whoever runs them can stop between any two moves. A Texas 42
// mini game: two characters on opposing teams, each with a steady average partner (PARTNER). A Tennessee 51 one: two
// characters, each team three copies of its character (John, 2026-12-20: "three of the same versus three", since two
// average partners drowned out each character's style). Both: four deals, each played twice with the characters
// swapping seats and cards. A Texas Moon mini game: three characters, two deals,
// each played three times so every character sits in every seat. A hand everyone passes is thrown in and dealt again,
// as the rules say. Pure: the mini game's number fixes its deals, so any of them replays exactly.

import type { GameId, GameState, SeatView } from "../games.ts";
import { GAMES } from "../games.ts";
import type { Seed } from "../rng.ts";
import type { Seat } from "../seats.ts";
import { seatsOf, teamOf } from "../seats.ts";
import { DEFAULT_OPTIONS } from "../t42/options.ts";
import type { HandResult } from "../t42/state.ts";
import type { Skills } from "./character.ts";
import { CHARACTERS } from "./characters.ts";
import { chooseActionWhy } from "./bot.ts";
import { HandRecord } from "./tourney-record.ts";

/** The steady average partner every character plays with in Texas 42: a little cautious, so the character does more bidding. */
export const PARTNER: { readonly name: string; readonly skills: Skills } = {
  name: "Partner",
  skills: { bid: 5, nerve: 3, trump: 5, memory: 5, read: 5, team: 5, look: 5, steady: 5, special: 5 },
};

/** Deals in a partnership mini game (each played twice), and in a Texas Moon one (each played three times). */
export const PAIR_DEALS = 4;
export const MOON_DEALS = 2;
/** How many times a hand everyone passed is dealt again before it is left out. */
const REDEALS = 12;
/**
 * An offense-against-defense deal is dealt again until the offense bids, this many times at most. 60 left about one
 * Texas 42 game in 17 short a hand (Pip and Bo bid about one deal in 25); a deal nobody bids on costs only its bidding.
 */
const OFFENSE_REDEALS = 400;

/** A mini game to play: its game, its number (which fixes its deals) and who plays, by index into CHARACTERS. */
export interface Job {
  readonly game: GameId;
  readonly i: number;
  readonly who: readonly number[];
  /** The test it belongs to; a standard mini game when left out. */
  readonly test?: Test;
}

/**
 * What the tournament tests: the standard mini games, or offense against defense (John, 2026-12-20: "one team never
 * bids and the other team only bids when they normally would ... then switching whose defensive offensive"): two
 * characters (or one against itself), every seat one of them, one side bidding as it would and the other never; each
 * deal played again with the characters' roles and cards swapped.
 */
export type Test = "standard" | "offDef";

/**
 * An offense-against-defense hand: which character was on offense (0 the first of `who`), how many seats it had (Texas
 * Moon: 1 or 2 of the 3; else half), its bid, made or set, and the points (Moon: the scores) each side took.
 */
export interface OffDefHand {
  readonly offense: 0 | 1;
  readonly offSeats: number;
  readonly made: boolean;
  readonly level: number;
  readonly special: Special;
  readonly offPts: number;
  readonly defPts: number;
  /** Deals the offense passed out before this one, its bid: how often it dares to bid. */
  readonly passed: number;
}

/** A special bid: Nello, a mark bid, or a shot at the moon; "" for a plain bid. */
export type Special = "" | "nello" | "marks" | "shoot";

/** A partnership hand: the side that bid (0: the first character's), what it bid, the points each side took. */
export interface PairHand {
  readonly side: 0 | 1;
  readonly made: boolean;
  readonly level: number;
  readonly special: Special;
  readonly pts: readonly [number, number];
  /** The character bid it, not a partner. */
  readonly byChar: boolean;
}

/** A Texas Moon hand: who bid (an index into the job's `who`), what, and what each scored. */
export interface MoonHand {
  readonly bidder: number;
  readonly made: boolean;
  readonly level: number;
  readonly special: Special;
  readonly pts: readonly number[];
}

export type Result =
  | {
      readonly kind: "pair";
      readonly game: GameId;
      readonly i: number;
      readonly who: readonly number[];
      readonly marks: readonly [number, number];
      readonly points: readonly [number, number];
      readonly hands: readonly PairHand[];
      /** Every hand as one line of the full record (tourney-record.ts). */
      readonly record: readonly string[];
    }
  | {
      readonly kind: "moon";
      readonly game: GameId;
      readonly i: number;
      readonly who: readonly number[];
      readonly scores: readonly number[];
      readonly hands: readonly MoonHand[];
      readonly record: readonly string[];
    }
  | {
      readonly kind: "offDef";
      readonly game: GameId;
      readonly i: number;
      readonly who: readonly number[];
      readonly hands: readonly OffDefHand[];
      readonly record: readonly string[];
    };

/** Who plays each seat: a character's index, or -1 for a partner. */
type Seating = readonly number[];

/**
 * Who sits where in a partnership mini game: the first character in seat `mine`, the second in the seat after it. In
 * Texas 42 the other seats are partners; in Tennessee 51 each team is all one character, its own team-mates.
 */
export function pairSeating(game: GameId, a: number, b: number, mine: Seat): Seating {
  const seats = seatsOf(GAMES[game].seatRing);
  const other: Seat = mine === 0 ? 1 : 0;
  if (game === "tn51") return seats.map((s) => (teamOf(s) === teamOf(mine) ? a : b));
  return seats.map((s) => (s === mine ? a : s === other ? b : -1));
}

/** A deal's seed: the mini game's number, the deal, and the redeal. */
const seedOf = (job: Job, deal: number, redeal: number): Seed => [100_000 + job.i, deal, redeal, 2026];

function moveOf(view: SeatView, who: number): ReturnType<typeof chooseActionWhy> {
  const c = CHARACTERS[who];
  return c === undefined
    ? chooseActionWhy(view, PARTNER.name, PARTNER.skills)
    : chooseActionWhy(view, c.name, c.skills[view.game]);
}

/** Who sits where as the record writes it: A, B (and C) the job's characters in order, - a partner. */
function seatLetters(job: Job, seating: Seating): string {
  return seating.map((c) => (c === -1 ? "-" : (["A", "B", "C"][job.who.indexOf(c)] ?? "?"))).join("");
}

interface Played {
  readonly state: GameState;
  /** The deals thrown in before this one. */
  readonly passed: number;
  /** The hand's line of the full record. */
  readonly line: string;
}

/** One hand from `seed` with `seating`, a move at a time; its end state, whose result is null when everyone passed. */
function* hand(job: Job, seed: Seed, seating: Seating, defends: Defends): Generator<void, Played> {
  const rules = GAMES[job.game];
  let state = rules.newGame(DEFAULT_OPTIONS, seed).state;
  const record = new HandRecord(state, seatLetters(job, seating));
  while (state.phase !== "handOver" && state.phase !== "gameOver") {
    const seat = state.turn;
    const applied =
      defends(seat) && state.phase === "bidding" ? defend(state, record) : botMove(state, seating, record);
    if (!applied.ok) throw new Error(`a bot's move was refused: ${applied.message}`);
    state = applied.state;
    yield;
  }
  return { state, line: record.line(state), passed: 0 };
}

/** Which seats only defend: they pass every bid (an offense-against-defense test); none in a standard mini game. */
type Defends = (seat: Seat) => boolean;
const NOBODY: Defends = () => false;

function defend(state: GameState, record: HandRecord): ReturnType<(typeof GAMES)[GameId]["apply"]> {
  record.defend();
  return GAMES[state.game].apply(state, state.turn, { type: "pass" });
}

function botMove(state: GameState, seating: Seating, record: HandRecord): ReturnType<(typeof GAMES)[GameId]["apply"]> {
  const rules = GAMES[state.game];
  const view = rules.view(state, state.turn);
  const move = moveOf(view, seating[state.turn] ?? -1);
  if (move.action !== null) record.move(state, view, move.action, move.full, move.why);
  return rules.apply(state, state.turn, move.action);
}

/** A hand dealt again while everyone passes; null when they passed every time. */
function* biddenHand(
  job: Job,
  deal: number,
  seating: Seating,
  defends: Defends = NOBODY,
  redeals = REDEALS,
): Generator<void, Played | null> {
  for (let redeal = 0; redeal <= redeals; redeal++) {
    const played = yield* hand(job, seedOf(job, deal, redeal), seating, defends);
    if (played.state.result !== null) return { ...played, passed: redeal };
  }
  return null;
}

const specialOf = (bid: { readonly nello?: boolean; readonly marks?: number; readonly shoot?: boolean }): Special =>
  bid.nello === true ? "nello" : (bid.marks ?? 1) > 1 ? "marks" : bid.shoot === true ? "shoot" : "";

const partnershipResult = (end: GameState | null): HandResult | null =>
  end === null || end.game === "moon" ? null : end.result;

/** A partnership hand's result as the mini game counts it, from the first character's side (`mine`, its seat). */
function pairHand(result: HandResult, seating: Seating, mine: Seat): PairHand {
  const sideOf = (team: number): 0 | 1 => (team === teamOf(mine) ? 0 : 1);
  const side = sideOf(teamOf(result.bidder));
  const pts: [number, number] = [0, 0];
  result.points.forEach((p, team) => (pts[sideOf(team)] += p));
  const made = result.outcome === "made" || result.outcome === "nelloMade";
  const byChar = seating[result.bidder] !== -1;
  return { side, made, level: result.bid.points, special: specialOf(result.bid), pts, byChar };
}

/** The marks each side won (the bidders if they made it, else the defenders) and the points each took. */
function totals(hands: readonly PairHand[]): { marks: [number, number]; points: [number, number] } {
  const won = (side: 0 | 1): number => hands.filter((h) => (h.made ? h.side : 1 - h.side) === side).length;
  const took = (side: 0 | 1): number => hands.reduce((sum, h) => sum + h.pts[side], 0);
  return { marks: [won(0), won(1)], points: [took(0), took(1)] };
}

/** A partnership mini game, a move at a time. */
function* pairGame(job: Job): Generator<void, Result> {
  const [a = 0, b = 1] = job.who;
  const hands: PairHand[] = [];
  const record: string[] = [];
  for (let deal = 0; deal < PAIR_DEALS; deal++) {
    for (const swap of [false, true]) {
      const mine: Seat = swap ? 1 : 0;
      const seating = pairSeating(job.game, a, b, mine);
      const played = yield* biddenHand(job, deal, seating);
      const result = partnershipResult(played?.state ?? null);
      if (result === null || played === null) continue;
      hands.push(pairHand(result, seating, mine));
      record.push(played.line);
    }
  }
  return { kind: "pair", game: job.game, i: job.i, who: [a, b], ...totals(hands), hands, record };
}

/** A Texas Moon mini game, a move at a time. */
function* moonGame(job: Job): Generator<void, Result> {
  const trio = job.who;
  const scores = trio.map(() => 0);
  const hands: MoonHand[] = [];
  const record: string[] = [];
  for (let k = 0; k < MOON_DEALS * 3; k++) {
    const turn = k % 3;
    const seating = [0, 1, 2].map((s) => trio[(s + turn) % 3] ?? 0);
    const played = yield* biddenHand(job, Math.floor(k / 3), seating);
    const end = played?.state ?? null;
    const result = end === null || end.game !== "moon" ? null : end.result;
    if (result === null || played === null) continue;
    record.push(played.line);
    const pts = trio.map((c) =>
      seating.reduce((sum, at, seat) => sum + (at === c ? (result.scored[seat] ?? 0) : 0), 0),
    );
    pts.forEach((p, n) => (scores[n] = (scores[n] ?? 0) + p));
    const bidder = trio.indexOf(seating[result.bidder] ?? 0);
    hands.push({ bidder, made: result.made, level: result.bid.tricks, special: specialOf(result.bid), pts });
  }
  return { kind: "moon", game: job.game, i: job.i, who: trio, scores, hands, record };
}

/**
 * The ways an offense-against-defense deal is played: which seats are on offense (in Texas 42 and Tennessee 51 the
 * even team; in Texas Moon one seat, then two), each with the first character on offense and then the second, so each
 * holds the offense's cards once. A character against itself plays each way once.
 */
function offDefWays(job: Job): { offense: 0 | 1; seats: readonly Seat[] }[] {
  const all = seatsOf(GAMES[job.game].seatRing);
  const sides: (readonly Seat[])[] = job.game === "moon" ? [[0], [0, 1]] : [all.filter((s) => teamOf(s) === 0)];
  const [a, b] = job.who;
  const roles: (0 | 1)[] = a === b ? [0] : [0, 1];
  return sides.flatMap((seats) => roles.map((offense) => ({ offense, seats })));
}

/** An offense-against-defense mini game, a move at a time: the same deals for every way of playing them. */
function* offDefGame(job: Job): Generator<void, Result> {
  const [a = 0, b = 1] = job.who;
  const hands: OffDefHand[] = [];
  const record: string[] = [];
  const ways = offDefWays(job);
  const deals = Math.ceil(8 / ways.length);
  for (let deal = 0; deal < deals; deal++)
    for (const way of ways) {
      const [off, def] = way.offense === 0 ? [a, b] : [b, a];
      const seating = seatsOf(GAMES[job.game].seatRing).map((s) => (way.seats.includes(s) ? off : def));
      const played = yield* biddenHand(job, deal, seating, (s) => !way.seats.includes(s), OFFENSE_REDEALS);
      const h = played === null ? null : offDefHand(played.state, way.offense, way.seats, played.passed);
      if (h === null || played === null) continue;
      hands.push(h);
      record.push(played.line);
    }
  return { kind: "offDef", game: job.game, i: job.i, who: [a, b], hands, record };
}

/** A hand's result as the offense-against-defense test counts it. */
function offDefHand(end: GameState, offense: 0 | 1, seats: readonly Seat[], passed: number): OffDefHand | null {
  if (end.game === "moon") {
    const r = end.result;
    if (r === null) return null;
    const off = r.scored.reduce((sum, p, seat) => sum + (seats.includes(seat as Seat) ? p : 0), 0);
    const def = r.scored.reduce((sum, p, seat) => sum + (seats.includes(seat as Seat) ? 0 : p), 0);
    const bid = { level: r.bid.tricks, special: specialOf(r.bid) };
    return { offense, offSeats: seats.length, made: r.made, ...bid, offPts: off, defPts: def, passed };
  }
  const r = end.result;
  if (r === null) return null;
  const made = r.outcome === "made" || r.outcome === "nelloMade";
  const offTeam = teamOf(seats[0] ?? 0);
  const [offPts = 0, defPts = 0] = offTeam === 0 ? r.points : [r.points[1], r.points[0]];
  const bid = { level: r.bid.points, special: specialOf(r.bid) };
  return { offense, offSeats: seats.length, made, ...bid, offPts, defPts, passed };
}

/** Plays `job`'s mini game a move at a time: each `next()` makes one move; the last returns its result. */
export function playMiniGame(job: Job): Generator<void, Result> {
  if (job.test === "offDef") return offDefGame(job);
  return job.game === "moon" ? moonGame(job) : pairGame(job);
}
