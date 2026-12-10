// Playing a study deal yourself (bot analysis; John, 2026-12-10): the same deal as a study game, seat 0 ("You") the
// bidder at the study's bid, the bots at every other seat. The bid is made for you; then you name trump (or make
// Moon's widow move) and play your own tiles, and the bots play theirs. What you did is kept, to compare with the
// bot's own play of the deal.

import { chooseAction } from "../engine/ai/bot.ts";
import type { SeatView } from "../engine/games.ts";
import type { Seat } from "../engine/seats.ts";
import { applyMoon } from "../engine/moon/game.ts";
import type { MoonAction, MoonState } from "../engine/moon/state.ts";
import { moonView } from "../engine/moon/view.ts";
import { apply } from "../engine/t42/game.ts";
import type { Action, GameState } from "../engine/t42/state.ts";
import { view } from "../engine/t42/view.ts";
import type { FeedStep, ReplaySpec } from "./replay.ts";
import { moonStart, tn51Start } from "./replay.ts";

/** Where the hands you played are kept on this device, as a JSON list (the analysis page shares them). */
export const MY_PLAYS_KEY = "tx42.myplays";

/** A hand you played: the deal, your moves in order, and whether the bid was made. */
export interface MyPlay {
  readonly spec: ReplaySpec;
  readonly moves: readonly unknown[];
  readonly made: boolean;
  /** The hand's result as the game gives it: with every trick played, all the points (or tricks) each side took. */
  readonly result?: unknown;
  readonly at: string;
}

/** The deals whose latest try was set, newest first: what to replay when you meant to play them differently. */
export function lostDeals(mine: readonly MyPlay[]): MyPlay[] {
  const latest = new Map<string, MyPlay>();
  for (const p of mine) {
    const { game, id, deal, level } = p.spec;
    const key = [game, id, deal, level].join(".");
    latest.delete(key);
    latest.set(key, p);
  }
  return [...latest.values()].filter((p) => !p.made).reverse();
}

/** A move: whose, and what. */
export interface Move {
  readonly seat: number;
  readonly action: unknown;
}

/** What a game needs to be played live: its rules' step and view, and where seat 0 decides. */
interface Rules<S> {
  step(s: S, seat: number, action: unknown): { state: S; events: FeedStep["events"] } | null;
  see(s: S, seat: number): SeatView;
  /** The bid made for you, at the study's level. */
  bid(spec: ReplaySpec): unknown;
  /** Whether the hand is still being bid or played. */
  live(s: S): boolean;
  turn(s: S): number;
  bidding(s: S): boolean;
}

const TN51_RULES: Rules<GameState> = {
  step: (s, seat, action) => {
    const r = apply(s, seat as never, action as Action);
    return r.ok ? { state: r.state, events: r.events } : null;
  },
  see: (s, seat) => view(s, seat as never),
  bid: (spec) => ({ type: "bid", bid: { points: spec.level, marks: spec.level === 51 ? 2 : 1, nello: false } }),
  live: (s) => s.phase === "bidding" || s.phase === "contract" || s.phase === "play",
  turn: (s) => s.turn,
  bidding: (s) => s.phase === "bidding",
};

const MOON_RULES: Rules<MoonState> = {
  step: (s, seat, action) => {
    const r = applyMoon(s, seat as never, action as MoonAction);
    return r.ok ? { state: r.state, events: r.events } : null;
  },
  see: (s, seat) => moonView(s, seat as never),
  bid: (spec) => ({ type: "bid", bid: { tricks: spec.level, shoot: false } }),
  live: (s) => s.phase === "bidding" || s.phase === "widow" || s.phase === "contract" || s.phase === "play",
  turn: (s) => s.turn,
  bidding: (s) => s.phase === "bidding",
};

/** One hand of a study deal played live. */
export class LiveHand<S> {
  readonly #rules: Rules<S>;
  readonly #spec: ReplaySpec;
  #state: S;
  readonly #yours: unknown[] = [];

  constructor(rules: Rules<S>, spec: ReplaySpec, start: S) {
    this.#rules = rules;
    this.#spec = spec;
    this.#state = start;
  }

  /** The deal: what seat 0 sees before the bidding. */
  dealt(handNo: number, dealer: Seat): FeedStep {
    return { events: [{ type: "dealt", handNo, dealer }], view: this.#rules.see(this.#state, 0) };
  }

  get over(): boolean {
    return !this.#rules.live(this.#state);
  }

  /** Whether the hand is still being bid (your bid and the others' passes, made for you). */
  get bidding(): boolean {
    return this.#rules.bidding(this.#state);
  }

  /** Whether it is your move now (not the bidding, which is made for you). */
  get yourTurn(): boolean {
    return !this.over && this.#rules.turn(this.#state) === 0 && !this.#rules.bidding(this.#state);
  }

  /** The next move that isn't yours: the bidding (your bid and the others' passes), or a bot's. Null on yours. */
  next(): Move | null {
    if (this.over || this.yourTurn) return null;
    const seat = this.#rules.turn(this.#state);
    if (this.#rules.bidding(this.#state))
      return { seat, action: seat === 0 ? this.#rules.bid(this.#spec) : { type: "pass" } };
    const seen = this.#rules.see(this.#state, seat);
    return { seat, action: chooseAction(seen) ?? seen.legal[0] };
  }

  /** Makes a move; what seat 0 then sees, or null when the rules refuse it. Your own moves are kept. */
  play(move: Move): FeedStep | null {
    const done = this.#rules.step(this.#state, move.seat, move.action);
    if (done === null) return null;
    if (move.seat === 0 && !this.#rules.bidding(this.#state)) this.#yours.push(move.action);
    this.#state = done.state;
    return { events: done.events, view: this.#rules.see(this.#state, 0) };
  }

  /** Your moves so far, in order. */
  get yours(): readonly unknown[] {
    return this.#yours;
  }
}

/** A study deal ready to play live: You at seat 0, the bidder. */
export function liveHand(spec: ReplaySpec): LiveHand<GameState> | LiveHand<MoonState> {
  return spec.game === "tn51"
    ? new LiveHand(TN51_RULES, spec, tn51Start(spec))
    : new LiveHand(MOON_RULES, spec, moonStart(spec));
}
