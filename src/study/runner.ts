// Hands out the study's work to its threads (John, 2026-12-09): each thread plays the next games of one hand at a
// time, in small chunks, so a pause loses little and a hand's games always count up from game 0 with no gaps. A hand
// is never with two threads at once.

import type { Tally } from "./play.ts";
import { addTally, NO_GAMES } from "./play.ts";

/** Games a thread plays before it reports back. */
export const CHUNK = 25;

/** Games `from` up to `to` of hand `id`. */
export interface Job {
  readonly id: number;
  readonly from: number;
  readonly to: number;
}

export interface Done {
  readonly id: number;
  readonly from: number;
  readonly tally: Tally;
}

/** A thread: it is sent jobs and answers each with what it played. */
export interface StudyThread {
  post(job: Job): void;
  listen(done: (d: Done) => void): void;
  stop(): void;
}

export class Runner {
  readonly #results: Map<number, Tally>;
  readonly #ids: readonly number[];
  readonly #target: number;
  readonly #busy = new Set<number>();
  readonly #threads: StudyThread[] = [];
  readonly #changed: () => void;

  /** Plays `ids` up to `target` games each, adding to `results` and calling `changed` after each report. */
  constructor(results: Map<number, Tally>, ids: readonly number[], target: number, changed: () => void) {
    this.#results = results;
    this.#ids = ids;
    this.#target = target;
    this.#changed = changed;
  }

  get running(): boolean {
    return this.#threads.length > 0;
  }

  /** Starts the threads; each takes the next hand that still needs games. */
  start(threads: readonly StudyThread[]): void {
    for (const thread of threads) {
      this.#threads.push(thread);
      thread.listen((d) => this.#done(thread, d));
      this.#feed(thread);
    }
  }

  /** Stops every thread; work in flight is dropped, and its games are played again next time. */
  stop(): void {
    for (const thread of this.#threads) thread.stop();
    this.#threads.length = 0;
    this.#busy.clear();
  }

  #done(thread: StudyThread, d: Done): void {
    this.#busy.delete(d.id);
    const had = this.#results.get(d.id) ?? NO_GAMES;
    if (had.games === d.from) this.#results.set(d.id, addTally(had, d.tally));
    this.#changed();
    if (this.#threads.includes(thread)) this.#feed(thread);
  }

  #feed(thread: StudyThread): void {
    const id = this.#ids.find((i) => !this.#busy.has(i) && (this.#results.get(i)?.games ?? 0) < this.#target);
    if (id === undefined) {
      thread.stop();
      this.#threads.splice(this.#threads.indexOf(thread), 1);
      if (this.#threads.length === 0) this.#changed();
      return;
    }
    const from = this.#results.get(id)?.games ?? 0;
    this.#busy.add(id);
    thread.post({ id, from, to: Math.min(from + CHUNK, this.#target) });
  }
}
