// Bot against bot, to prove one bot stronger than another (R-042). Two bots, A and B, play whole games to the match
// target on the same seeded deals: every deal is played once for each way of seating the two, so the luck of the deal
// cancels out. In Texas 42 and Tennessee 51 that is each team in turn (each deal twice); in Texas Moon, every way of
// giving the three seats to the two bots with both at the table (each deal six times: A at one seat, then at two).
// A game's hands are dealt from its deal's seed and the hand number alone, so every seating sees the same hands.
// Alongside the wins it counts how each bot bids and how its contracts fare, and times each decision.

import { DEFAULT_OPTIONS } from "../src/engine/t42/options.ts";
import type { Action, GameEvent, GameId, GameState, SeatView } from "../src/engine/games.ts";
import { GAMES } from "../src/engine/games.ts";
import type { Seat } from "../src/engine/seats.ts";
import { seatsOf } from "../src/engine/seats.ts";

/** A bot: a seat's view in, one of its legal moves out (`chooseAction` is one). */
export type Bot = (view: SeatView) => Action | null;

export interface MatchSpec {
  readonly game: GameId;
  /** Games to play, rounded down to whole deals (two games a deal, six in Texas Moon). */
  readonly games: number;
  readonly a: Bot;
  readonly b: Bot;
  /** The first deal's seed number; the deals are numbered on from it. */
  readonly firstDeal?: number;
  /** Told every move's new state and events, to study the games (tools/calibrate-bidding.ts). */
  readonly onApplied?: (state: GameState, events: readonly GameEvent[]) => void;
  /** Each deal played once, in the first seating: for studying one bot against itself, where the seatings repeat. */
  readonly oneSeating?: boolean;
}

/** What one bot did over a match, as counts. */
export interface BotTally {
  wins: number;
  /** Turns in an auction, and how many of them were bids rather than passes. */
  bidTurns: number;
  bids: number;
  /** Bids of one mark (Texas Moon: plain bids), and their points (tricks) added up, for the average bid. */
  pointBids: number;
  pointBidTotal: number;
  /** Hands this bot won the bid and played, and how many it made. */
  contracts: number;
  made: number;
  /** Hands played at more than one mark (84 in Texas 42), or a shoot in Texas Moon, and how many were made. */
  big: number;
  bigMade: number;
  nello: number;
  nelloMade: number;
  /** Bids made, by level ("30", "2x", "30 Nello", Texas Moon's "5" or "shoot"). */
  readonly bidsAt: { [level: string]: number };
  /** Contracts played and made, by level and contract kind ("31 pip", "2x pip", "30 Nello nello"). */
  readonly playedAt: { [levelAndKind: string]: [played: number, made: number] };
  /** Marks this bot's team scored (partnership games). */
  marks: number;
}

export interface Timing {
  decisions: number;
  totalMs: number;
  maxMs: number;
  /** Each decision's time in the play of a hand, in the order made. */
  readonly playMs: number[];
}

export interface MatchResult {
  readonly game: GameId;
  readonly deals: number;
  readonly games: number;
  readonly a: BotTally;
  readonly b: BotTally;
  /** Hands dealt, and how many were thrown in because everyone passed. */
  readonly hands: number;
  readonly thrownIn: number;
  /** A's share of the games won, with its 95% interval (from the spread of A's share deal by deal). */
  readonly share: { readonly mean: number; readonly low: number; readonly high: number };
  /** A's share of each deal's games, deal by deal, so matches played in parts can be joined (`joinMatches`). */
  readonly dealShares: readonly number[];
  /** Decision times, A's then B's: the only part of a result that changes from run to run. */
  readonly time: readonly [Timing, Timing];
}

function emptyTally(): BotTally {
  return {
    wins: 0,
    bidTurns: 0,
    bids: 0,
    pointBids: 0,
    pointBidTotal: 0,
    contracts: 0,
    made: 0,
    big: 0,
    bigMade: 0,
    nello: 0,
    nelloMade: 0,
    bidsAt: {},
    playedAt: {},
    marks: 0,
  };
}

/** The ways of seating the bots: each set of sides A plays (bit n: side n), with both bots at the table. */
function seatings(sideCount: number): number[] {
  const everySide = (1 << sideCount) - 1;
  return Array.from({ length: everySide - 1 }, (_, n) => n + 1);
}

/** One game being played: which seats are A's, and the counts it adds to. */
interface Table {
  readonly isA: (seat: Seat) => boolean;
  readonly tally: readonly [BotTally, BotTally];
  readonly time: readonly [Timing, Timing];
  readonly hands: { dealt: number; thrownIn: number };
}

function tallyOf(table: Table, seat: Seat): BotTally {
  return table.tally[table.isA(seat) ? 0 : 1];
}

type Event<Type extends GameEvent["type"]> = Extract<GameEvent, { readonly type: Type }>;

function countBid(table: Table, event: Event<"bid">): void {
  const tally = tallyOf(table, event.seat);
  tally.bidTurns++;
  tally.bids++;
  const level = levelOf(event.bid);
  tally.bidsAt[level] = (tally.bidsAt[level] ?? 0) + 1;
  const bid = event.bid;
  const plain = "tricks" in bid ? !bid.shoot : bid.marks === 1 && !bid.nello;
  if (!plain) return;
  tally.pointBids++;
  tally.pointBidTotal += "tricks" in bid ? bid.tricks : bid.points;
}

/** Whether a played hand was made, and whether it was bid at more than one mark (or a shoot), or was a Nello. */
function kindOfHand(result: Event<"handEnded">["result"]): { made: boolean; big: boolean; nello: boolean } {
  const bid = result.bid;
  return {
    made: "outcome" in result ? result.outcome === "made" || result.outcome === "nelloMade" : result.made,
    big: "tricks" in bid ? bid.shoot : bid.marks > 1 && !bid.nello,
    nello: result.contract.kind === "nello",
  };
}

function countHand(table: Table, event: Event<"handEnded">): void {
  const tally = tallyOf(table, event.result.bidder);
  const { made, big, nello } = kindOfHand(event.result);
  tally.contracts++;
  tally.made += Number(made);
  tally.big += Number(big);
  tally.bigMade += Number(big && made);
  tally.nello += Number(nello);
  tally.nelloMade += Number(nello && made);
  const key = `${levelOf(event.result.bid)} ${event.result.contract.kind}`;
  const [played, madeBefore] = tally.playedAt[key] ?? [0, 0];
  tally.playedAt[key] = [played + 1, madeBefore + Number(made)];
  if ("team" in event.result) {
    // Seat 0 is on team 0 and seat 1 on team 1, in every partnership game.
    tallyOf(table, event.result.team as Seat).marks += event.result.marks;
  }
}

function count(table: Table, event: GameEvent): void {
  switch (event.type) {
    case "dealt":
      table.hands.dealt++;
      return;
    case "thrownIn":
      table.hands.thrownIn++;
      return;
    case "passed":
      tallyOf(table, event.seat).bidTurns++;
      return;
    case "bid":
      countBid(table, event);
      return;
    case "handEnded":
      countHand(table, event);
      return;
    default:
      return;
  }
}

/** The move of the bot in `view`'s seat, timed. */
function move(table: Table, spec: MatchSpec, view: SeatView): Action | null {
  const isA = table.isA(view.seat);
  const timing = table.time[isA ? 0 : 1];
  const start = performance.now();
  const action = (isA ? spec.a : spec.b)(view);
  const ms = performance.now() - start;
  timing.decisions++;
  timing.totalMs += ms;
  timing.maxMs = Math.max(timing.maxMs, ms);
  if (view.phase === "play") timing.playMs.push(ms);
  return action;
}

/** Plays deal `deal`'s game to its end, and says whether A won it. */
function playOne(table: Table, spec: MatchSpec, deal: number): boolean {
  const rules = GAMES[spec.game];
  const started = rules.newGame(DEFAULT_OPTIONS, [deal, 0x42, 0, 0]);
  for (const event of started.events) count(table, event);
  let state: GameState = started.state;
  for (let moves = 0; state.phase !== "gameOver"; moves++) {
    if (moves > 100_000) throw new Error(`deal ${deal} never ended`);
    const applied =
      state.phase === "handOver"
        ? rules.applyHost(state, { type: "nextHand", seed: [deal, state.handNo, 0x42, 1] })
        : rules.apply(state, state.turn, move(table, spec, rules.view(state, state.turn)));
    if (!applied.ok) throw new Error(`deal ${deal}: ${applied.message}`);
    for (const event of applied.events) count(table, event);
    spec.onApplied?.(applied.state, applied.events);
    state = applied.state;
  }
  const winner = state.winner;
  if (winner === null) throw new Error(`deal ${deal} ended with no winner`);
  return seatsOf(rules.seatRing).some((seat) => rules.seatRing.sideOf(seat) === winner && table.isA(seat));
}

/** The mean of `shares` with its 95% interval, by the normal approximation. */
function interval(shares: readonly number[]): MatchResult["share"] {
  const n = shares.length;
  const mean = shares.reduce((sum, x) => sum + x, 0) / n;
  const variance = n > 1 ? shares.reduce((sum, x) => sum + (x - mean) ** 2, 0) / (n - 1) : 0;
  const half = 1.96 * Math.sqrt(variance / n);
  return { mean, low: Math.max(0, mean - half), high: Math.min(1, mean + half) };
}

/**
 * Plays `spec`'s match: every deal once for each seating of A and B. The interval is taken over deals, not games,
 * because a deal's games share its hands and so are not independent.
 */
export function playMatch(spec: MatchSpec): MatchResult {
  const ring = GAMES[spec.game].seatRing;
  const every = seatings(new Set(seatsOf(ring).map((seat) => ring.sideOf(seat))).size);
  const ways = spec.oneSeating === true ? every.slice(0, 1) : every;
  const deals = Math.floor(spec.games / ways.length);
  const tally = [emptyTally(), emptyTally()] as const;
  const time: [Timing, Timing] = [
    { decisions: 0, totalMs: 0, maxMs: 0, playMs: [] },
    { decisions: 0, totalMs: 0, maxMs: 0, playMs: [] },
  ];
  const hands = { dealt: 0, thrownIn: 0 };
  const shares: number[] = [];
  for (let d = 0; d < deals; d++) {
    const deal = (spec.firstDeal ?? 1) + d;
    let wonByA = 0;
    for (const way of ways) {
      const isA = (seat: Seat): boolean => ((way >> ring.sideOf(seat)) & 1) === 1;
      const aWon = playOne({ isA, tally, time, hands }, spec, deal);
      tally[aWon ? 0 : 1].wins++;
      wonByA += aWon ? 1 : 0;
    }
    shares.push(wonByA / ways.length);
  }
  return {
    game: spec.game,
    deals,
    games: deals * ways.length,
    a: tally[0],
    b: tally[1],
    hands: hands.dealt,
    thrownIn: hands.thrownIn,
    share: interval(shares),
    dealShares: shares,
    time,
  };
}

/**
 * A bid's level as the tallies name it: its points, its marks ("2x") or Texas Moon's tricks, or a shoot; a Nello has
 * no points (R-046), so "Nello", or its marks when 2 or more ("2x Nello").
 */
export function levelOf(bid: Event<"bid">["bid"]): string {
  if ("tricks" in bid) return bid.shoot ? "shoot" : String(bid.tricks);
  const marks = bid.marks > 1 ? `${bid.marks}x` : "";
  if (bid.nello) return marks === "" ? "Nello" : `${marks} Nello`;
  return marks === "" ? String(bid.points) : marks;
}

function addTallies(a: BotTally, b: BotTally): BotTally {
  const bidsAt = { ...a.bidsAt };
  for (const [level, n] of Object.entries(b.bidsAt)) bidsAt[level] = (bidsAt[level] ?? 0) + n;
  const playedAt = { ...a.playedAt };
  for (const [key, [played, made]] of Object.entries(b.playedAt)) {
    const [p, m] = playedAt[key] ?? [0, 0];
    playedAt[key] = [p + played, m + made];
  }
  const sum = (key: Exclude<keyof BotTally, "bidsAt" | "playedAt">): number => a[key] + b[key];
  return {
    wins: sum("wins"),
    bidTurns: sum("bidTurns"),
    bids: sum("bids"),
    pointBids: sum("pointBids"),
    pointBidTotal: sum("pointBidTotal"),
    contracts: sum("contracts"),
    made: sum("made"),
    big: sum("big"),
    bigMade: sum("bigMade"),
    nello: sum("nello"),
    nelloMade: sum("nelloMade"),
    bidsAt,
    playedAt,
    marks: sum("marks"),
  };
}

function addTimes(a: Timing, b: Timing): Timing {
  return {
    decisions: a.decisions + b.decisions,
    totalMs: a.totalMs + b.totalMs,
    maxMs: Math.max(a.maxMs, b.maxMs),
    playMs: [...a.playMs, ...b.playMs],
  };
}

/** One match from matches of the same two bots played on different deals (in parallel, say). */
export function joinMatches(parts: readonly MatchResult[]): MatchResult {
  const [first, ...rest] = parts;
  if (first === undefined) throw new Error("joinMatches needs at least one match");
  return rest.reduce((joined, part) => {
    const dealShares = [...joined.dealShares, ...part.dealShares];
    return {
      game: joined.game,
      deals: joined.deals + part.deals,
      games: joined.games + part.games,
      a: addTallies(joined.a, part.a),
      b: addTallies(joined.b, part.b),
      hands: joined.hands + part.hands,
      thrownIn: joined.thrownIn + part.thrownIn,
      share: interval(dealShares),
      dealShares,
      time: [addTimes(joined.time[0], part.time[0]), addTimes(joined.time[1], part.time[1])],
    };
  }, first);
}
