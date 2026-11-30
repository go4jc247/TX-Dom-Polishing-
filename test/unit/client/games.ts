// Random games through the real engine (Texas 42, or Tennessee 51), move by move, for the client's display tests. Every kind of event comes up
// over a few dozen games: the bidder lays down whenever it may, and a seat passes half the time, so lay-downs and
// thrown-in hands both happen.

import { next, seedRng } from "../../../src/engine/rng.ts";
import type { RngState } from "../../../src/engine/rng.ts";
import { apply, applyHost, newGame } from "../../../src/engine/t42/game.ts";
import type { Ruleset } from "../../../src/engine/t42/ruleset.ts";
import { T42 } from "../../../src/engine/t42/ruleset.ts";
import { legalActions } from "../../../src/engine/t42/moves.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { Action, GameEvent, GameState } from "../../../src/engine/t42/state.ts";
import { accepted } from "../engine/t42/fixtures.ts";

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

function pick(legal: readonly Action[], draw: (count: number) => number): Action {
  const layDown = legal.find((a) => a.type === "layDown");
  const pass = legal.find((a) => a.type === "pass");
  const action = layDown ?? (pass !== undefined && draw(2) === 0 ? pass : legal[draw(legal.length)]);
  if (action === undefined) throw new Error("no legal move");
  return action;
}

/** Game `n` (from 1) of a partnership game, from its opening deal to its end; marks to win is 3 to keep it short. */
export function* randomGame(n: number, ruleset: Ruleset = T42): Generator<Move> {
  let rng: RngState = seedRng([n, 7, 0, 0]);
  const draw = (count: number): number => {
    const [value, rest] = next(rng);
    rng = rest;
    return value % count;
  };
  let state = opening(n, ruleset).state;
  for (let moves = 0; state.phase !== "gameOver"; moves += 1) {
    if (moves > 2000) throw new Error("game did not end");
    const host = state.phase === "handOver";
    const { state: after, events } = accepted(
      host
        ? applyHost(state, { type: "nextHand", seed: [n, moves, 0, 0] })
        : apply(state, state.turn, pick(legalActions(state, state.turn), draw)),
    );
    yield { before: state, events, after, host };
    state = after;
  }
}

/** The opening deal of game `n`: its events and the state they lead to. */
export function opening(
  n: number,
  ruleset: Ruleset = T42,
): { readonly events: readonly GameEvent[]; readonly state: GameState } {
  return newGame(ruleset, { ...DEFAULT_OPTIONS, marksToWin: 3 }, [n, 1, 0, 0]);
}
