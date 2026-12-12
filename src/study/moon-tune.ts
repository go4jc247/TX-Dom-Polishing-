// The Texas Moon bidding tuner (John, 2026-12-11): rounds of whole Moon games. One seat bids with the tuned brain
// (moon-tune-brain.ts) learned from every round before; the other two are today's bots, so each round's wins show
// whether the tuning helps. Every hand of every seat adds to what is learned: how often bids the formula rated so were
// really made, and how often each score went on to win. Round 1 is today's bot throughout, to learn from.

import { chooseAction } from "../engine/ai/bot.ts";
import { chanceOfMoonBid } from "../engine/ai/moon/bidding.ts";
import { MOON_BIDDING } from "../engine/ai/moon/weights.ts";
import { moonContractChoices } from "../engine/moon/bidding.ts";
import { applyMoon, applyMoonHost, newMoonGame } from "../engine/moon/game.ts";
import type { MoonAction, MoonBid, MoonState } from "../engine/moon/state.ts";
import { moonView } from "../engine/moon/view.ts";
import type { Seat } from "../engine/seats.ts";
import { DEFAULT_OPTIONS } from "../engine/t42/options.ts";
import type { Tile } from "../engine/tiles.ts";
import type { Brain, BidChoice } from "./moon-tune-brain.ts";
import { bestChoice, binOf, brainFrom, cellOf, kindOf, ODDS_SIZE, WORTH_SIZE } from "./moon-tune-brain.ts";

/** Jobs in a round (each a hand number's games), and rounds in all: 40 jobs of 25 games make a round of 1,000. */
export const SLOTS = 40;
export const ROUNDS = 12;

export const roundOf = (id: number): number => Math.floor(id / SLOTS);

export interface TuneTally {
  readonly games: number;
  /** Games the tuned seat won, hands played, and the tuned seat's bids, made, shoots and shoots made. */
  readonly wins: number;
  readonly hands: number;
  readonly bids: number;
  readonly made: number;
  readonly shoots: number;
  readonly shootsMade: number;
  /** What every hand taught: made and tried per bid and tenth, won and seen per score (moon-tune-brain.ts). */
  readonly odds: readonly number[];
  readonly worth: readonly number[];
  readonly passed: readonly number[];
}

const zeros = (n: number): number[] => Array.from({ length: n }, () => 0);

export const NO_TUNE: TuneTally = {
  ...{ games: 0, wins: 0, hands: 0, bids: 0, made: 0, shoots: 0, shootsMade: 0 },
  ...{ odds: zeros(ODDS_SIZE), worth: zeros(WORTH_SIZE), passed: zeros(WORTH_SIZE) },
};

const sum = (a: readonly number[], b: readonly number[]): number[] => a.map((x, i) => x + (b[i] ?? 0));

export function addTune(a: TuneTally, b: TuneTally): TuneTally {
  return {
    games: a.games + b.games,
    wins: a.wins + b.wins,
    hands: a.hands + b.hands,
    bids: a.bids + b.bids,
    made: a.made + b.made,
    shoots: a.shoots + b.shoots,
    shootsMade: a.shootsMade + b.shootsMade,
    odds: sum(a.odds, b.odds),
    worth: sum(a.worth, b.worth),
    passed: sum(a.passed, b.passed),
  };
}

/** The brain for round `round`'s games: everything the earlier rounds learned; none for the first round. */
export function brainBefore(results: ReadonlyMap<number, TuneTally>, round: number): string | undefined {
  if (round === 0) return undefined;
  let all = NO_TUNE;
  for (const [id, t] of results) if (roundOf(id) < round) all = addTune(all, t);
  return JSON.stringify({ odds: all.odds, worth: all.worth, passed: all.passed });
}

const CONTRACTS = moonContractChoices(DEFAULT_OPTIONS);

/** The tuned seat's bid: pass or a legal bid, whichever gives the best chance of winning the game. */
function tunedBid(state: MoonState, seat: Seat, brain: Brain): MoonAction | undefined {
  const view = moonView(state, seat);
  const hand = state.hands[seat] ?? [];
  const choices: BidChoice[] = view.legal.flatMap((a): BidChoice[] => {
    if (a.type === "pass") return [{ bid: null, judged: 0 }];
    if (a.type !== "bid") return [];
    return [{ bid: a.bid, judged: chanceOfMoonBid(MOON_BIDDING, hand, CONTRACTS, a.bid) }];
  });
  const best = bestChoice(brain, choices, state.scores, seat);
  if (best === undefined) return view.legal[0];
  return best.bid === null ? { type: "pass" } : { type: "bid", bid: best.bid as MoonBid };
}

/** One game's lessons as it is played. */
interface Game {
  readonly tuned: Seat;
  /** Each seat's score against the best other at each hand's start; and the same for the seats that left a hand to others. */
  readonly starts: { seat: Seat; mine: number; theirs: number }[];
  readonly passes: { seat: Seat; mine: number; theirs: number }[];
  /** This hand's starting scores, until the auction is decided. */
  open: { seat: Seat; mine: number; theirs: number }[];
  /** Each hand's dealt tiles, for the formula's chance of the bid that won the auction. */
  dealt: readonly (readonly Tile[])[];
  handNo: number;
  bid: { kind: number; bin: number; tuned: boolean; shoot: boolean } | null;
}

function noteStart(state: MoonState, game: Game): void {
  if (state.handNo === game.handNo) return;
  game.handNo = state.handNo;
  game.dealt = state.hands;
  game.bid = null;
  game.open = state.scores.map((mine, seat) => {
    const theirs = Math.max(...state.scores.filter((_, s) => s !== seat));
    return { seat: seat as Seat, mine, theirs };
  });
  game.starts.push(...game.open);
}

function noteAuction(state: MoonState, game: Game): void {
  const high = state.high;
  if (state.phase === "bidding" || game.open.length === 0) return;
  game.passes.push(...game.open.filter((s) => s.seat !== high?.seat));
  game.open = [];
  const bid = high?.bid ?? null;
  if (game.bid !== null || high === null || bid === null) return;
  const judged = chanceOfMoonBid(MOON_BIDDING, game.dealt[high.seat] ?? [], CONTRACTS, bid);
  game.bid = { kind: kindOf(bid), bin: binOf(judged), tuned: high.seat === game.tuned, shoot: bid.shoot };
}

/** Adds a finished hand to the tally. */
function noteHand(made: boolean, game: Game, t: Tallying): void {
  const bid = game.bid;
  t.hands += 1;
  if (bid === null) return;
  const at = (bid.kind * 10 + bid.bin) * 2;
  (t.odds as number[])[at] = (t.odds[at] ?? 0) + (made ? 1 : 0);
  (t.odds as number[])[at + 1] = (t.odds[at + 1] ?? 0) + 1;
  if (!bid.tuned) return;
  t.bids += 1;
  t.made += made ? 1 : 0;
  t.shoots += bid.shoot ? 1 : 0;
  t.shootsMade += bid.shoot && made ? 1 : 0;
}

type Tallying = { -readonly [K in keyof TuneTally]: TuneTally[K] };

/** The move of whoever is to act: the tuned seat bids with the brain, everyone else as today's bots. */
function moveOf(state: MoonState, game: Game, brain: Brain | null): MoonAction {
  const seat = state.turn;
  const view = moonView(state, seat);
  const tuned = brain !== null && state.phase === "bidding" && seat === game.tuned;
  const move = (tuned ? tunedBid(state, seat, brain) : chooseAction(view)) ?? view.legal[0];
  if (move === undefined) throw new Error("the tuner found no move");
  return move;
}

/** The next state of a game, and whether a hand just ended made (null when none ended). */
function step(state: MoonState, game: Game, brain: Brain | null, seed: readonly number[]) {
  if (state.phase === "handOver") {
    const next = applyMoonHost(state, { type: "nextHand", seed: [seed[0] ?? 0, seed[1] ?? 0, state.handNo + 1, 9] });
    if (!next.ok) throw new Error(`the tuner's next hand was refused: ${next.message}`);
    return { state: next.state, ended: null };
  }
  const applied = applyMoon(state, state.turn, moveOf(state, game, brain));
  if (!applied.ok) throw new Error(`the tuner's move was refused: ${applied.message}`);
  const end = applied.events.find((e) => e.type === "handEnded");
  return { state: applied.state, ended: end?.type === "handEnded" ? end.result.made : null };
}

/** Adds the game's winner to the tally: the tuned seat's win, and each score's and each pass's outcome. */
function finish(winner: Seat | null, game: Game, t: Tallying): void {
  t.games += 1;
  t.wins += winner === game.tuned ? 1 : 0;
  for (const [list, table] of [
    [game.starts, t.worth],
    [game.passes, t.passed],
  ] as const)
    for (const s of list) {
      const at = cellOf(s.mine, s.theirs) * 2;
      (table as number[])[at] = (table[at] ?? 0) + (winner === s.seat ? 1 : 0);
      (table as number[])[at + 1] = (table[at + 1] ?? 0) + 1;
    }
}

/** Plays one whole game, adding what it teaches to `t`. */
function playGame(id: number, g: number, brain: Brain | null, t: Tallying): void {
  const seed = [id + 1, g + 1, 0x7e, 3];
  const tuned = ((id * 7 + g) % 3) as Seat;
  const game: Game = { tuned, starts: [], passes: [], open: [], dealt: [], handNo: -1, bid: null };
  let state = newMoonGame(DEFAULT_OPTIONS, [id + 1, g + 1, 0x7e, 3]).state;
  for (let moves = 0; state.phase !== "gameOver" && moves < 20_000; moves++) {
    if (state.phase === "bidding") noteStart(state, game);
    const next = step(state, game, brain, seed);
    state = next.state;
    noteAuction(state, game);
    if (next.ended !== null) noteHand(next.ended, game, t);
  }
  finish(state.winner, game, t);
}

/** Games `from` up to `to` of tuner job `id`, the tuned seat bidding with `brainText` (none: today's bot). */
export function playTune(id: number, from: number, to: number, brainText?: string): TuneTally {
  const brain = brainFrom(brainText);
  const t = { ...NO_TUNE, odds: zeros(ODDS_SIZE), worth: zeros(WORTH_SIZE), passed: zeros(WORTH_SIZE) };
  for (let g = from; g < to; g++) playGame(id, g, brain, t);
  return t;
}

const LISTS = ["odds", "worth", "passed"] as const;
const COUNTS = ["games", "wins", "hands", "bids", "made", "shoots", "shootsMade"] as const;

/** The tuner's results file: one line per job, its counts and what it learned. */
export function tuneCsv(results: ReadonlyMap<number, TuneTally>): string {
  const ids = [...results.keys()].sort((a, b) => a - b);
  const lines = ids.flatMap((id) => {
    const t = results.get(id);
    return t === undefined || t.games === 0
      ? []
      : [[id, ...COUNTS.map((k) => t[k]), ...LISTS.map((k) => t[k].join(" "))].join(",")];
  });
  return [["id", ...COUNTS, ...LISTS].join(","), ...lines].join("\n") + "\n";
}

/** The results in a tuner file; lines it can't read are skipped. */
export function fromTuneCsv(text: string): Map<number, TuneTally> {
  const out = new Map<number, TuneTally>();
  const sizes = { odds: ODDS_SIZE, worth: WORTH_SIZE, passed: WORTH_SIZE };
  for (const row of text.split(/\r?\n/).slice(1)) {
    const cells = row.split(",");
    const counts = cells.slice(0, 1 + COUNTS.length).map(Number);
    const lists = LISTS.map((k, i) => (cells[1 + COUNTS.length + i] ?? "").split(" ").map(Number));
    const good =
      counts.length === 1 + COUNTS.length &&
      counts.every((n) => Number.isInteger(n) && n >= 0) &&
      LISTS.every((k, i) => lists[i]?.length === sizes[k] && lists[i].every((n) => Number.isInteger(n) && n >= 0));
    if (!good) continue;
    const [id = 0, ...rest] = counts;
    const tally = Object.fromEntries([
      ...COUNTS.map((k, i) => [k, rest[i] ?? 0]),
      ...LISTS.map((k, i) => [k, lists[i]]),
    ]);
    out.set(id, tally as unknown as TuneTally);
  }
  return out;
}

const pct = (n: number, d: number): string => `${d === 0 ? 0 : Math.round((100 * n) / d)}%`;

/** Each round so far: the tuned seat's wins (a fair share is 33%), its bids and shoots made. */
function roundLines(results: ReadonlyMap<number, TuneTally>): string[] {
  const rounds = new Map<number, TuneTally>();
  for (const [id, t] of results) rounds.set(roundOf(id), addTune(rounds.get(roundOf(id)) ?? NO_TUNE, t));
  return [...rounds]
    .sort((a, b) => a[0] - b[0])
    .map(([r, t]) => {
      const who = r === 0 ? " (today's bot)" : "";
      return (
        `Round ${r + 1}${who}: ${t.games} games, wins ${pct(t.wins, t.games)}, bids made ${pct(t.made, t.bids)}, ` +
        `shoots ${t.shoots} made ${pct(t.shootsMade, t.shoots)}.`
      );
    });
}

/** How often shoots were really made, by the formula's chance. */
function shootLine(results: ReadonlyMap<number, TuneTally>): string {
  let all = NO_TUNE;
  for (const t of results.values()) all = addTune(all, t);
  const parts = [4, 5, 6, 7, 8, 9].flatMap((bin) => {
    const at = (4 * 10 + bin) * 2;
    const tried = all.odds[at + 1] ?? 0;
    return tried < 10 ? [] : [`${bin * 10}s: ${pct(all.odds[at] ?? 0, tried)}`];
  });
  return parts.length === 0 ? "" : `Shoots really made, by the formula's chance: ${parts.join(", ")}.`;
}

/** The tuner's score so far, round by round, and the real odds of a shoot. */
export function tuneSummary(results: ReadonlyMap<number, TuneTally>): string {
  return [...roundLines(results), shootLine(results)].join(" ");
}
