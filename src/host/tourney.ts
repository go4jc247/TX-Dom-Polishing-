// The bot tournament on a thread of its own (R-099), as the page's tournament worker runs it (client/web/
// tourney-worker.ts): it plays the mini games it is sent (engine/ai/tournament.ts) a move at a time, waits while the
// page says the page's own bots are thinking, and on Light rests after each move as long as the move took, so it
// works about half the time. Time comes in through the injected clock, as everywhere in the host.

import type { Job, Result } from "../engine/ai/tournament.ts";
import { playMiniGame } from "../engine/ai/tournament.ts";
import type { MatchJob, MatchResult } from "../engine/ai/bracket-match.ts";
import { playMatch } from "../engine/ai/bracket-match.ts";

/**
 * What the page sends: a mini game to play, a tournament match to play out (R-103, played before any mini game), a
 * pause or a go-on, and whether to rest between moves.
 */
export type TourneyAsk =
  | { readonly t: "job"; readonly job: Job }
  | { readonly t: "match"; readonly match: MatchJob }
  | { readonly t: "pause" }
  | { readonly t: "resume" }
  | { readonly t: "light"; readonly on: boolean };

/** What the thread answers: a mini game's result, or what went wrong. */
export type TourneyReply =
  | { readonly t: "done"; readonly result: Result }
  | { readonly t: "match"; readonly result: MatchResult }
  | { readonly t: "failed"; readonly why: string };

/** The thread's clock: now, in ms, and a wait of `ms` (0: just long enough to hear the page). */
export interface TourneyClock {
  now(): number;
  rest(ms: number): Promise<void>;
}

/** The longest Light rests after one move. */
const MAX_REST_MS = 2000;

export class TourneyPlayer {
  readonly #post: (reply: TourneyReply) => void;
  readonly #clock: TourneyClock;
  readonly #jobs: Job[] = [];
  readonly #matches: MatchJob[] = [];
  #paused = false;
  #light = false;
  #working = false;
  #wake: (() => void) | null = null;

  constructor(post: (reply: TourneyReply) => void, clock: TourneyClock) {
    this.#post = post;
    this.#clock = clock;
  }

  /** Takes one message from the page. */
  hear(ask: TourneyAsk): void {
    if (ask.t === "job" || ask.t === "match") {
      if (ask.t === "job") this.#jobs.push(ask.job);
      else this.#matches.push(ask.match);
      void this.#work();
    } else if (ask.t === "light") this.#light = ask.on;
    else {
      this.#paused = ask.t === "pause";
      if (this.#paused) return;
      this.#wake?.();
      this.#wake = null;
    }
  }

  async #work(): Promise<void> {
    if (this.#working) return;
    this.#working = true;
    for (let next = this.#next(); next !== null; next = this.#next()) {
      try {
        this.#post(await next());
      } catch (err) {
        this.#post({ t: "failed", why: err instanceof Error ? (err.stack ?? err.message) : String(err) });
      }
    }
    this.#working = false;
  }

  /** The next thing to play, a tournament match before a mini game; null when there is nothing. */
  #next(): (() => Promise<TourneyReply>) | null {
    const match = this.#matches.shift();
    if (match !== undefined) return async () => ({ t: "match", result: await this.#play(playMatch(match)) });
    const job = this.#jobs.shift();
    return job === undefined ? null : async () => ({ t: "done", result: await this.#play(playMiniGame(job)) });
  }

  async #play<R>(game: Generator<void, R>): Promise<R> {
    for (;;) {
      while (this.#paused) await new Promise<void>((go) => (this.#wake = go));
      const from = this.#clock.now();
      const step = game.next();
      if (step.done === true) return step.value;
      await this.#clock.rest(this.#light ? Math.min(MAX_REST_MS, this.#clock.now() - from) : 0);
    }
  }
}
