// A tournament match the bots play out on their own (R-103, John, 2026-12-15: "a regular style tournament"): a whole
// game between the bot characters at its seats, to the tournament's marks in Texas 42 and Tennessee 51, to 21 in Texas
// Moon, a move at a time so whoever runs it can stop between any two moves. Pure: the match's seed fixes its deals.

import type { GameId, GameState } from "../games.ts";
import { GAMES } from "../games.ts";
import type { Seed } from "../rng.ts";
import type { Seat } from "../seats.ts";
import { DEFAULT_OPTIONS } from "../t42/options.ts";
import { CHARACTERS } from "./characters.ts";
import { chooseActionAs } from "./bot.ts";

/** A match to play: its game, its id, its seed, each seat's character (an index into CHARACTERS), and the marks. */
export interface MatchJob {
  readonly game: GameId;
  readonly id: string;
  readonly seed: number;
  readonly seats: readonly number[];
  /** Marks to win in Texas 42 and Tennessee 51; Texas Moon is played to 21. */
  readonly target: number;
}

/** How a match ended: the winning team and each team's marks, or each seat's score and the bids each made. */
export type MatchResult =
  | { readonly id: string; readonly kind: "pair"; readonly winner: 0 | 1; readonly marks: readonly number[] }
  | {
      readonly id: string;
      readonly kind: "moon";
      readonly winner: Seat;
      readonly scores: readonly number[];
      readonly bidsMade: readonly number[];
    };

const dealSeed = (job: MatchJob, hand: number): Seed => [job.seed >>> 0, hand, 7, 2026];

/** The bid each seat made in the events of one move, counted into `made`. */
function countMade(state: GameState, events: readonly { readonly type: string }[], made: number[]): void {
  for (const e of events) {
    if (e.type !== "handEnded" || state.game !== "moon" || state.result === null) continue;
    if (state.result.made) made[state.result.bidder] = (made[state.result.bidder] ?? 0) + 1;
  }
}

function resultOf(job: MatchJob, state: GameState, made: readonly number[]): MatchResult {
  if (state.game === "moon")
    return { id: job.id, kind: "moon", winner: state.winner ?? 0, scores: state.scores, bidsMade: made };
  return { id: job.id, kind: "pair", winner: state.winner === 1 ? 1 : 0, marks: state.marks };
}

/** Plays `job`'s match a move at a time: each `next()` makes one move; the last returns how it ended. */
export function* playMatch(job: MatchJob): Generator<void, MatchResult> {
  const rules = GAMES[job.game];
  let state = rules.newGame({ ...DEFAULT_OPTIONS, marksToWin: job.target }, dealSeed(job, 0)).state;
  const made = job.seats.map(() => 0);
  while (state.phase !== "gameOver") {
    if (state.phase === "handOver") {
      const dealt = rules.applyHost(state, { type: "nextHand", seed: dealSeed(job, state.handNo) });
      if (!dealt.ok) throw new Error(`a match's deal was refused: ${dealt.message}`);
      state = dealt.state;
      continue;
    }
    const seat = state.turn;
    const c = CHARACTERS[job.seats[seat] ?? -1];
    const view = rules.view(state, seat);
    const action = c === undefined ? null : chooseActionAs(view, c.name, c.skills[job.game]);
    const applied = rules.apply(state, seat, action ?? view.legal[0]);
    if (!applied.ok) throw new Error(`a bot's move was refused: ${applied.message}`);
    state = applied.state;
    countMade(state, applied.events, made);
    yield;
  }
  return resultOf(job, state, made);
}
