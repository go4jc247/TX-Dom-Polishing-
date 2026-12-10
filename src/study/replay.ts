// Replays for the bot analysis page (John, 2026-12-10): any study game played again move by move, every hand face up.
// The study's deals are fixed by their numbers and the bots always make the same moves, so a game is replayed by
// playing it again from its numbers: a Tennessee 51 Deep hand and deal at a bid with a chosen trump, or a Texas Moon
// hand and deal (the widow is the deal's) at a bid with a chosen widow move, the bot naming trump after it.

import type { Contract } from "../engine/core/contract.ts";
import { isTrump } from "../engine/core/contract.ts";
import { chooseAction } from "../engine/ai/bot.ts";
import { applyMoon } from "../engine/moon/game.ts";
import type { MoonAction, MoonEvent, MoonState } from "../engine/moon/state.ts";
import { moonView } from "../engine/moon/view.ts";
import type { Tile } from "../engine/tiles.ts";
import { apply } from "../engine/t42/game.ts";
import type { Action, GameEvent, GameState } from "../engine/t42/state.ts";
import { DEFAULT_OPTIONS } from "../engine/t42/options.ts";
import { view } from "../engine/t42/view.ts";
import type { SeatView } from "../engine/games.ts";
import { contractWord, DEEP_TN51, deepHand, tableFor } from "./deep.ts";
import { moonHand, tableFor as moonTable, WIDOWS } from "./deep-moon.ts";

/** One moment of a replay: what every seat holds, the trick on the table, the score, and what just happened. */
export interface Frame {
  readonly hands: readonly (readonly Tile[])[];
  /** The trick being played: each play's seat and tile, in order. */
  readonly trick: readonly { readonly seat: number; readonly tile: Tile }[];
  /** The seat that took the trick shown, once it is complete. */
  readonly takenBy: number | null;
  /** Points (Tennessee 51) or tricks (Moon) for the bidder's side, then the others. */
  readonly score: readonly [number, number];
  /** Whether each tile is trump, once trump is named. */
  readonly trumps: readonly Tile[];
  readonly note: string;
  /** Moon: the widow, face up, until the bidder decides. */
  readonly widow: Tile | null;
  readonly done: "made" | "set" | null;
}

export interface Replay {
  readonly seats: number;
  /** Seats on the bidder's side: Tennessee 51's three partners, or Moon's bidder alone. */
  readonly side: readonly number[];
  readonly frames: readonly Frame[];
}

const dash = (t: Tile): string => `${t[0]}-${t[1]}`;
const PIP_NAMES = ["blanks", "ones", "twos", "threes", "fours", "fives", "sixes", "sevens"];

/** A contract in words: "fives", "no-trump", "doubles". */
export function contractName(c: Contract): string {
  if (c.kind === "pip") return PIP_NAMES[c.pip] ?? String(c.pip);
  return c.kind === "noTrump" ? "no-trump" : c.kind === "doubles" ? "doubles" : c.kind;
}

/** A contract from its study word ("5", "noTrump", "doubles", "doubles-high"). */
export function contractFrom(word: string): Contract {
  if (word === "noTrump") return { kind: "noTrump" };
  if (word.startsWith("doubles")) return { kind: "doubles", followMe: word === "doubles" };
  return { kind: "pip", pip: Number(word) as never };
}

const trumpsIn = (tiles: readonly Tile[], c: Contract | null): Tile[] =>
  c === null ? [] : tiles.filter((t) => isTrump(t, c));

/** The trick on the table and the score as a replay goes, for the bidder's `side` and the others. */
interface Step {
  trick: { seat: number; tile: Tile }[];
  score: [number, number];
  readonly side: readonly number[];
}

/** What a move did, in words, and the trick it ended (if any). */
function noteFor(
  seat: number,
  action: { type: string; tile?: Tile; call?: boolean },
  events: readonly (GameEvent | MoonEvent)[],
): string {
  if (action.type === "callDouble")
    return `P${seat + 1} ${action.call === true ? "calls" : "doesn't call"} for the trump double`;
  const won = events.find((e) => e.type === "trickWon");
  const laid = events.find((e) => e.type === "laidDown");
  const played = action.type === "play" && action.tile !== undefined ? `P${seat + 1} plays ${dash(action.tile)}` : "";
  if (laid?.type === "laidDown") return `P${laid.seat + 1} lays down: the rest of the tricks are theirs`;
  if (won?.type === "trickWon")
    return `${played}. P${won.seat + 1} takes the trick${won.points > 0 ? `, ${won.points} points` : ""}`;
  return played;
}

/** A move on the trick and the score: a new trick once the last was taken; the taker's side scores `worth`. */
function record(
  step: Step,
  last: Frame | undefined,
  move: { seat: number; action: { type: string; tile?: Tile } },
  events: readonly (GameEvent | MoonEvent)[],
  worth: (points: number) => number,
): number | null {
  if (last?.takenBy !== null) step.trick = [];
  if (move.action.type === "play" && move.action.tile !== undefined)
    step.trick.push({ seat: move.seat, tile: move.action.tile });
  const won = events.find((e) => e.type === "trickWon");
  if (won?.type !== "trickWon") return null;
  step.score[step.side.includes(won.seat) ? 0 : 1] += worth(won.points);
  return won.seat;
}

/** The frame for the step's trick and score with these hands. */
function frameOf(
  step: Step,
  hands: Frame["hands"],
  trumps: Frame["trumps"],
  rest: Pick<Frame, "note" | "takenBy" | "done">,
): Frame {
  return { hands, trick: [...step.trick], score: [...step.score], trumps, widow: null, ...rest };
}

/** One frame per move of a partnership hand from `start` (trump named) to its end. */
function playOut(start: GameState, side: readonly number[], first: string): Frame[] {
  let state = start;
  const step: Step = { trick: [], score: [0, 0], side };
  const all = [...state.hands.flat()];
  const trumps = trumpsIn(all, state.contract);
  const frames = [frameOf(step, state.hands, trumps, { note: first, takenBy: null, done: null })];
  while (state.phase === "play") {
    const seat = state.turn;
    const action: Action | undefined = chooseAction(view(state, seat)) ?? view(state, seat).legal[0];
    if (action === undefined) break;
    const result = apply(state, seat, action);
    if (!result.ok) throw new Error(`the replay's move was refused: ${result.message}`);
    const takenBy = record(step, frames.at(-1), { seat, action }, result.events, (p) => p);
    state = result.state;
    const done = state.result === null ? null : state.result.outcome === "made" ? "made" : "set";
    frames.push(frameOf(step, state.hands, trumps, { note: noteFor(seat, action, result.events), takenBy, done }));
  }
  return frames;
}

/** Tennessee 51 Deep hand `id`, deal `game`, bid at `points`, with `trump` named. */
export function replayTn51(id: number, game: number, points: number, trump: Contract): Replay {
  const start = tableFor(DEEP_TN51, deepHand(id), id, game, points);
  const named = apply(start, 0, { type: "contract", contract: trump });
  if (!named.ok) throw new Error(`the replay's trump was refused: ${named.message}`);
  const first = `P1 bid ${points} and names ${contractName(trump)}`;
  return { seats: 6, side: [0, 2, 4], frames: playOut(named.state, [0, 2, 4], first) };
}

/** The study's word for the contract the bot names for Tennessee 51 hand `id`. */
export const tn51Word = (c: Contract): string => contractWord(c);

/** Moon's widow move as an option: 0 keeps the hand, 1 to 7 throw away the hand's tile of that place. */
function moonMove(hand: readonly Tile[], option: number): MoonAction {
  const tile = hand[option - 1];
  return option === 0 || tile === undefined ? { type: "keep" } : { type: "swap", tile };
}

/** Texas Moon hand `id`, its deal `deal` (the widow is its (deal mod 15)th unseen tile), bid at `tricks`. */
export function replayMoon(id: number, deal: number, tricks: number, option: number): Replay {
  const hand = moonHand(id);
  let state: MoonState = moonTable(hand, id, deal, tricks);
  const widow = state.widow;
  const look = (note: string, w: Tile | null): Frame => ({
    hands: state.hands,
    trick: [],
    takenBy: null,
    score: [0, 0],
    trumps: [],
    note,
    widow: w,
    done: null,
  });
  const frames: Frame[] = [look(`P1 bid ${tricks} tricks. The widow is ${widow === null ? "?" : dash(widow)}`, widow)];
  const move = moonMove(hand, option);
  const moved = applyMoon(state, 0, move);
  if (!moved.ok) throw new Error(`the replay's widow move was refused: ${moved.message}`);
  state = moved.state;
  const said =
    move.type === "swap"
      ? `P1 takes the widow and throws away ${dash(move.tile)}`
      : "P1 keeps the hand: the widow goes back";
  frames.push(look(said, null));
  return { seats: 3, side: [0], frames: [...frames, ...moonPlay(state)] };
}

/** Moon from the bidder naming trump to the end, tricks counted per side. */
function moonPlay(start: MoonState): Frame[] {
  let state = start;
  const frames: Frame[] = [];
  const step: Step = { trick: [], score: [0, 0], side: [0] };
  while (state.phase === "contract" || state.phase === "play") {
    const seat = state.turn;
    const seen = moonView(state, seat);
    const action = chooseAction(seen) ?? seen.legal[0];
    if (action === undefined) break;
    const result = applyMoon(state, seat, action);
    if (!result.ok) throw new Error(`the replay's Moon move was refused: ${result.message}`);
    const takenBy = record(step, frames.at(-1), { seat, action }, result.events, () => 1);
    state = result.state;
    frames.push(moonFrame(state, step, { seat, action }, result.events, takenBy));
  }
  return frames;
}

/** A Moon frame after `action`: trumps marked once named, tricks for the bidder and the others. */
function moonFrame(
  state: MoonState,
  step: Step,
  move: { readonly seat: number; readonly action: MoonAction },
  events: readonly MoonEvent[],
  takenBy: number | null,
): Frame {
  const note =
    move.action.type === "contract"
      ? `P1 names ${contractName(move.action.contract)}`
      : noteFor(move.seat, move.action, events).replace(/, \d+ points$/, "");
  const seen = [...state.hands.flat(), ...step.trick.map((p) => p.tile)];
  const done = state.result === null ? null : state.result.made ? "made" : "set";
  return frameOf(step, state.hands, trumpsIn(seen, state.contract), { note, takenBy, done });
}

/** The widow move the bot makes on Moon hand `id`, deal `deal`, at a bid of `tricks`, as an option (0 keeps). */
export function botMoonOption(id: number, deal: number, tricks: number): number {
  const hand = moonHand(id);
  const move = chooseAction(moonView(moonTable(hand, id, deal, tricks), 0));
  return move?.type === "swap" ? hand.indexOf(move.tile) + 1 : 0;
}

/** Moon deals per hand in the discard check: game G of widow W is deal 15G + W. */
export const moonDeal = (game: number, widow: number): number => WIDOWS * game + widow;

/** The rules a study deal is played under on the table: the study's, with every trick played (John, 2026-12-10). */
export const REPLAY_OPTIONS = { ...DEFAULT_OPTIONS, playEveryTrick: true };

/** A study game to watch on the game's own table: which game, hand and deal, the bid, and the choice to make. */
export interface ReplaySpec {
  readonly game: "tn51" | "moon";
  readonly id: number;
  readonly deal: number;
  readonly level: number;
  /** A Tennessee 51 trump in the study's words, or a Moon widow move (0 keeps, 1 to 7 throw that tile). */
  readonly choice: string;
}

/** What seat 0 sees after each move: the events and its view, as the game's table is sent them. */
export interface FeedStep {
  readonly events: readonly (GameEvent | MoonEvent)[];
  readonly view: SeatView;
}

/** A replay spec in a page address: "tn51.2693.5.34.noTrump". */
export function specOf(text: string): ReplaySpec | null {
  const [game, id, deal, level, ...choice] = text.split(".");
  const numbers = [id, deal, level].map(Number);
  if ((game !== "tn51" && game !== "moon") || !numbers.every((n) => Number.isInteger(n) && n >= 0)) return null;
  const [i = 0, d = 0, l = 0] = numbers;
  return { game, id: i, deal: d, level: l, choice: choice.join(".") };
}

export const specText = (s: ReplaySpec): string => [s.game, s.id, s.deal, s.level, s.choice].join(".");

/**
 * A Tennessee 51 study deal before the bidding, seat 0 to bid first (the dealer is seat 5), every trick played: the
 * bid's result is the study's, and the hand goes on to show all it would have taken.
 */
export function tn51Start(spec: ReplaySpec): GameState {
  const table = tableFor(DEEP_TN51, deepHand(spec.id), spec.id, spec.deal, spec.level);
  return { ...table, options: REPLAY_OPTIONS, phase: "bidding", bids: [], high: null, turn: 0, dealer: 5 };
}

/** A Texas Moon study deal (its widow set aside) before the bidding, seat 0 to bid first. */
export function moonStart(spec: ReplaySpec): MoonState {
  const table = moonTable(moonHand(spec.id), spec.id, spec.deal, spec.level);
  return { ...table, phase: "bidding", bids: [], high: null, turn: 0, dealer: 2 };
}

/** Runs `next` from `start` until it gives no move, collecting what seat 0 sees after each. */
function feedFrom<S>(start: S, next: (s: S) => { seat: number; action: unknown } | null, step: Stepper<S>): FeedStep[] {
  const out: FeedStep[] = [];
  let state = start;
  for (let move = next(state); move !== null; move = next(state)) {
    const done = step(state, move.seat, move.action);
    out.push({ events: done.events, view: done.view });
    state = done.state;
  }
  return out;
}

type Stepper<S> = (s: S, seat: number, action: unknown) => { state: S; events: FeedStep["events"]; view: SeatView };

/**
 * Tennessee 51: the deal, seat 0 bids the level and the others pass, seat 0 names `trump`, and the bots play it out,
 * as seat 0 sees it. The first step is the deal itself.
 */
function feedTn51(spec: ReplaySpec): FeedStep[] {
  const start = tn51Start(spec);
  const bid: Action = { type: "bid", bid: { points: spec.level, marks: spec.level === 51 ? 2 : 1, nello: false } };
  const trump = contractFrom(spec.choice);
  const next = (s: GameState): { seat: number; action: unknown } | null => {
    if (s.phase === "bidding") return { seat: s.turn, action: s.turn === 0 ? bid : { type: "pass" } };
    if (s.phase === "contract") return { seat: 0, action: { type: "contract", contract: trump } };
    if (s.phase !== "play") return null;
    const action = chooseAction(view(s, s.turn)) ?? view(s, s.turn).legal[0];
    return action === undefined ? null : { seat: s.turn, action };
  };
  const step: Stepper<GameState> = (s, seat, action) => {
    const r = apply(s, seat as never, action as Action);
    if (!r.ok) throw new Error(`the replay's move was refused: ${r.message}`);
    return { state: r.state, events: r.events, view: view(r.state, 0) };
  };
  const dealt: FeedStep = { events: [{ type: "dealt", handNo: start.handNo, dealer: 5 }], view: view(start, 0) };
  return [dealt, ...feedFrom(start, next, step)];
}

/** Texas Moon: the deal, seat 0 bids the level and the others pass, seat 0's widow move, then the bots. */
function feedMoon(spec: ReplaySpec): FeedStep[] {
  const hand = moonHand(spec.id);
  const start = moonStart(spec);
  const move = moonMove(hand, Number(spec.choice));
  const next = (s: MoonState): { seat: number; action: unknown } | null => {
    const bid = { type: "bid", bid: { tricks: spec.level, shoot: false } };
    if (s.phase === "bidding") return { seat: s.turn, action: s.turn === 0 ? bid : { type: "pass" } };
    if (s.phase === "widow") return { seat: 0, action: move };
    if (s.phase !== "contract" && s.phase !== "play") return null;
    const action = chooseAction(moonView(s, s.turn)) ?? moonView(s, s.turn).legal[0];
    return action === undefined ? null : { seat: s.turn, action };
  };
  const step: Stepper<MoonState> = (s, seat, action) => {
    const r = applyMoon(s, seat as never, action as MoonAction);
    if (!r.ok) throw new Error(`the replay's Moon move was refused: ${r.message}`);
    return { state: r.state, events: r.events, view: moonView(r.state, 0) };
  };
  const dealt: FeedStep = { events: [{ type: "dealt", handNo: start.handNo, dealer: 2 }], view: moonView(start, 0) };
  return [dealt, ...feedFrom(start, next, step)];
}

/** Everything seat 0 is sent while watching `spec`: the deal, then each move. */
export function feedOf(spec: ReplaySpec): FeedStep[] {
  return spec.game === "tn51" ? feedTn51(spec) : feedMoon(spec);
}
