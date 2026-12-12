// Random games through the real engine (Texas 42, or Tennessee 51; Texas Moon apart), move by move, for the client's
// display tests. Every kind of event comes up over a few dozen games: the bidder lays down whenever it may, and a seat
// passes half the time, so lay-downs and thrown-in hands both happen.

import { next, seedRng } from "../../../src/engine/rng.ts";
import type { RngState } from "../../../src/engine/rng.ts";
import { apply, applyHost, newGame } from "../../../src/engine/t42/game.ts";
import type { Ruleset } from "../../../src/engine/t42/ruleset.ts";
import { T42 } from "../../../src/engine/t42/ruleset.ts";
import { legalActions } from "../../../src/engine/t42/moves.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { Action, GameEvent, GameState } from "../../../src/engine/t42/state.ts";
import { accepted, movedBeforeR031 } from "../engine/t42/fixtures.ts";
import { applyMoon, applyMoonHost, newMoonGame } from "../../../src/engine/moon/game.ts";
import { legalMoonActions } from "../../../src/engine/moon/moves.ts";
import type { MoonAction, MoonEvent, MoonState } from "../../../src/engine/moon/state.ts";
import { MOON_SEAT_RING } from "../../../src/engine/moon/state.ts";
import { moonView } from "../../../src/engine/moon/view.ts";
import { seatsOf } from "../../../src/engine/seats.ts";
import type { MoonTable } from "../../../src/client/ui/table.ts";
import { fromView } from "../../../src/client/ui/table.ts";

/** One move of a game: the state before it, its events and the state after. `host` marks a deal. */
export interface Move {
  readonly before: GameState;
  readonly events: readonly GameEvent[];
  readonly after: GameState;
  readonly host: boolean;
}

export const GAMES = 60;

/** The kinds of event a run of GAMES games must reach. */
export const ALL_KINDS: readonly GameEvent["type"][] = [
  "dealt",
  "bid",
  "passed",
  "thrownIn",
  "contractSet",
  "doubleCall",
  "played",
  "trickWon",
  "laidDown",
  "handEnded",
  "gameEnded",
];

function pick<A extends { readonly type: string }>(legal: readonly A[], draw: (count: number) => number): A {
  const layDown = legal.find((a) => a.type === "layDown");
  const pass = legal.find((a) => a.type === "pass");
  const action = layDown ?? (pass !== undefined && draw(2) === 0 ? pass : legal[draw(legal.length)]);
  if (action === undefined) throw new Error("no legal move");
  return action;
}

/**
 * The moves a random seat picks from: Nello only with a bid of all the points, as before R-031. Nello with every bid
 * would make half of all bids Nellos, and these display tests need the trump hands, lay-downs and thrown-in hands
 * their games had.
 */
function randomChoices(ruleset: Ruleset, state: GameState): Action[] {
  const high = state.high?.bid;
  return legalActions(state, state.turn).filter((move) => movedBeforeR031(ruleset, high, move));
}

/** Game `n` (from 1) of a partnership game, from its opening deal to its end; marks to win is 3 to keep it short. */
export function* randomGame(n: number, ruleset: Ruleset = T42): Generator<Move> {
  const draw = drawer(n);
  let state = opening(n, ruleset).state;
  for (let moves = 0; state.phase !== "gameOver"; moves += 1) {
    if (moves > 2000) throw new Error("game did not end");
    const host = state.phase === "handOver";
    const { state: after, events } = accepted(
      host
        ? applyHost(state, { type: "nextHand", seed: [n, moves, 0, 0] })
        : apply(state, state.turn, pick(randomChoices(ruleset, state), draw)),
    );
    yield { before: state, events, after, host };
    state = after;
  }
}

/** Game `n`'s draws: a number below `count` each time, the same run every time. */
function drawer(n: number): (count: number) => number {
  let rng: RngState = seedRng([n, 7, 0, 0]);
  return (count) => {
    const [value, rest] = next(rng);
    rng = rest;
    return value % count;
  };
}

/** One move of a Texas Moon game: the state before it, its events and the state after. */
export interface MoonMove {
  readonly before: MoonState;
  readonly events: readonly MoonEvent[];
  readonly after: MoonState;
}

/**
 * The moves a random Texas Moon seat picks from: in the bidding, pass or the lowest bid, and a shoot only in every
 * fourth hand. Random
 * play sets nearly every bid, and a set bid costs the bidder its bid (RULES-MOON.md 6.2), so higher bids and more
 * shoots would sink every score and the game would never reach 21.
 */
function moonChoices(state: MoonState): MoonAction[] {
  const legal = legalMoonActions(state, state.turn);
  if (state.phase !== "bidding") return legal;
  const plain = legal.find((a) => a.type === "bid" && !a.bid.shoot);
  const shoot = legal.find((a) => a.type === "bid" && a.bid.shoot);
  const pass: MoonAction[] = legal.filter((a) => a.type === "pass");
  const bids = plain === undefined ? [] : [plain, plain, plain];
  const shoots = shoot === undefined || state.handNo % 4 !== 0 ? [] : [shoot];
  return [...pass, ...pass, ...pass, ...bids, ...shoots];
}

/** Texas Moon's game `n` (from 1), from its opening deal to its end, its moves picked as randomGame's are. */
export function* randomMoonGame(n: number): Generator<MoonMove> {
  const draw = drawer(n);
  let state = newMoonGame(DEFAULT_OPTIONS, [n, 1, 0, 0]).state;
  for (let moves = 0; state.phase !== "gameOver"; moves += 1) {
    if (moves > 3000) throw new Error("game did not end");
    const result =
      state.phase === "handOver"
        ? applyMoonHost(state, { type: "nextHand", seed: [n, moves, 0, 0] })
        : applyMoon(state, state.turn, pick(moonChoices(state), draw));
    if (!result.ok) throw new Error(result.message);
    yield { before: state, events: result.events, after: result.state };
    state = result.state;
  }
}

/** Every seat's table after every move of Texas Moon's games 1 to `games`. */
export function* moonTables(games: number): Generator<MoonTable> {
  for (let n = 1; n <= games; n += 1) {
    for (const move of randomMoonGame(n)) {
      for (const seat of seatsOf(MOON_SEAT_RING)) yield fromView(moonView(move.after, seat));
    }
  }
}

/** The opening deal of game `n`: its events and the state they lead to. */

export function opening(
  n: number,
  ruleset: Ruleset = T42,
): { readonly events: readonly GameEvent[]; readonly state: GameState } {
  return newGame(ruleset, { ...DEFAULT_OPTIONS, marksToWin: 3 }, [n, 1, 0, 0]);
}
