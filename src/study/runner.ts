// Hands out the study's work (either mode) to its threads (John, 2026-12-09): each thread plays the next games of one hand at a
// time, in small chunks, so a pause loses little and a hand's games always count up from game 0 with no gaps. A hand
// is never with two threads at once.

/** What a thread reports: at least how many games it played. */
export interface Counted {
  readonly games: number;
}

/** Games a thread plays before it reports back. */
export const CHUNK = 25;

/** Games `from` up to `to` of hand `id`, in the sweep study or Deep mode. */
export interface Job {
  readonly mode: Mode;
  readonly id: number;
  readonly from: number;
  readonly to: number;
}

/** The study's modes: the sweep study, and Deep mode for Tennessee 51, Texas 42 and Texas Moon, and
 * the Moon discard check. */
export type Mode = "sweep" | "deep" | "deep42" | "moon" | "moonx" | "offs" | "moonfix";

export interface Done<T extends Counted = Counted> {
  readonly id: number;
  readonly from: number;
  readonly tally: T;
}

/** A thread: it is sent jobs and answers each with what it played. */
export interface StudyThread<T extends Counted = Counted> {
  post(job: Job): void;
  listen(done: (d: Done<T>) => void): void;
  stop(): void;
}

/** How a mode's tallies start and add up. */
export interface Tallies<T extends Counted> {
  readonly mode: Mode;
  readonly none: T;
  add(a: T, b: T): T;
}

export class Runner<T extends Counted> {
  readonly #results: Map<number, T>;
  readonly #kind: Tallies<T>;
  readonly #ids: () => Iterable<number>;
  readonly #target: number;
  readonly #busy = new Set<number>();
  readonly #threads: StudyThread<T>[] = [];
  readonly #changed: () => void;

  /** Plays the hands `ids` gives, in order, up to `target` games each, adding to `results`; `changed` after each report. */
  constructor(
    kind: Tallies<T>,
    results: Map<number, T>,
    ids: () => Iterable<number>,
    target: number,
    changed: () => void,
  ) {
    this.#kind = kind;
    this.#results = results;
    this.#ids = ids;
    this.#target = target;
    this.#changed = changed;
  }

  get running(): boolean {
    return this.#threads.length > 0;
  }

  /** Starts the threads; each takes the next hand that still needs games. */
  start(threads: readonly StudyThread<T>[]): void {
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

  #done(thread: StudyThread<T>, d: Done<T>): void {
    this.#busy.delete(d.id);
    const had = this.#results.get(d.id) ?? this.#kind.none;
    if (had.games === d.from) this.#results.set(d.id, this.#kind.add(had, d.tally));
    this.#changed();
    if (this.#threads.includes(thread)) this.#feed(thread);
  }

  /** The first hand that is neither with a thread nor done. */
  #next(): number | undefined {
    for (const id of this.#ids())
      if (!this.#busy.has(id) && (this.#results.get(id)?.games ?? 0) < this.#target) return id;
    return undefined;
  }

  #feed(thread: StudyThread<T>): void {
    const id = this.#next();
    if (id === undefined) {
      thread.stop();
      this.#threads.splice(this.#threads.indexOf(thread), 1);
      if (this.#threads.length === 0) this.#changed();
      return;
    }
    const from = this.#results.get(id)?.games ?? 0;
    this.#busy.add(id);
    thread.post({ mode: this.#kind.mode, id, from, to: Math.min(from + CHUNK, this.#target) });
  }
}
