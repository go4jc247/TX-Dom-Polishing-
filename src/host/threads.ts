// Bots thinking on other threads (R-043), whatever threads the platform has: the server's worker threads, the page's
// Web Worker. A thread is handed a seat's view and answers with the bot's move; the thinker here sends each view to the
// thread with the fewest open, so one room's long think never holds up another's while a thread is free. A thread that
// fails is dropped and its open views are thought through again elsewhere; with no thread left, bots think inline.

import { chooseAction } from "../engine/ai/bot.ts";
import type { Why } from "../engine/ai/why.ts";
import { explained } from "../engine/ai/why.ts";
import type { Action, SeatView } from "../engine/games.ts";
import type { Cancel, Log, Thinker, Timers } from "./sources.ts";

/** What a thread is sent: a view to answer, numbered so the answer finds its way back. */
export interface BotAsk {
  readonly id: number;
  readonly view: SeatView;
  /** The character the bot plays as (R-098); The Professor when none. */
  readonly character?: string;
}

/** What a thread answers: the bot's move (null: it found none), or what went wrong working it out. */
export type BotReply =
  | { readonly id: number; readonly action: Action | null; readonly why?: Why }
  | { readonly id: number; readonly failed: string };

/** What a bot thread does with each ask, on the thread it runs on. */
export function answerAsk(ask: BotAsk): BotReply {
  try {
    // Why the bot moved as it did goes with the move, to the game's log (John, 2026-12-13).
    const { result, why } = explained(() => chooseAction(ask.view, ask.character));
    return { id: ask.id, action: result, why };
  } catch (err) {
    return {
      id: ask.id,
      failed: err instanceof Error ? (err.stack ?? err.message) : String(err),
    };
  }
}

/** One other thread, as the platform gives it. */
export interface BotThread {
  post(ask: BotAsk): void;
  /** `reply` gets each answer; `failed` is called when the thread dies, after which it answers nothing more. */
  listen(reply: (reply: BotReply) => void, failed: (why: string) => void): void;
  /** Ends the thread; `failed` is not called for it. */
  stop(): void;
}

/**
 * How long a thread may take to answer before it is taken for dead (a browser can end a worker without a word): far
 * longer than the longest think on a slow phone, a few seconds.
 */
export const ANSWER_DEADLINE_MS = 60_000;

/** One think, wherever it is sent: a cancel marks it, and the mark moves with it when a thread fails. */
interface Open {
  readonly view: SeatView;
  readonly character: string | undefined;
  readonly done: (action: Action | null, why?: Why) => void;
  cancelled: boolean;
}

/** A think sent to a thread, with the deadline for its answer. */
interface Sent {
  readonly open: Open;
  readonly deadline: Cancel;
}

interface Lane {
  readonly thread: BotThread;
  /** What the thread is working on, cancelled thinks too: a thread can't stop a think, so it is busy till it answers. */
  readonly open: Map<number, Sent>;
  alive: boolean;
}

/** The ask for an open think: its character only when it has one, so an ask is the same as before characters. */
function askOf(id: number, open: Open): BotAsk {
  return open.character === undefined ? { id, view: open.view } : { id, view: open.view, character: open.character };
}

/** A thinker over bot threads, falling back on thinking inline when it has none left. */
export class ThreadThinker implements Thinker {
  readonly #lanes: Lane[];
  readonly #log: Log;
  readonly #timers: Timers;
  #next = 0;

  constructor(threads: readonly BotThread[], log: Log, timers: Timers) {
    this.#log = log;
    this.#timers = timers;
    this.#lanes = threads.map((thread) => ({
      thread,
      open: new Map<number, Sent>(),
      alive: true,
    }));
    for (const lane of this.#lanes)
      lane.thread.listen(
        (reply) => this.#replied(lane, reply),
        (why) => this.#failed(lane, why),
      );
  }

  /** How many threads are still working. */
  get threads(): number {
    return this.#lanes.filter((lane) => lane.alive).length;
  }

  think(view: SeatView, done: (action: Action | null, why?: Why) => void, character?: string): Cancel {
    const open: Open = { view, character, done, cancelled: false };
    this.#send(open);
    return () => {
      open.cancelled = true;
    };
  }

  /** Sends a view to the freest thread, or thinks it through inline when no thread is left or it can't be sent. */
  #send(open: Open): void {
    const lane = this.#freest();
    if (lane === null) return this.#inline(open);
    const id = ++this.#next;
    try {
      lane.thread.post(askOf(id, open));
    } catch (err) {
      this.#log(`a view could not be sent to a bot thread: ${err instanceof Error ? err.message : String(err)}`);
      return this.#inline(open);
    }
    const deadline = this.#timers.after(ANSWER_DEADLINE_MS, () => this.#overdue(lane));
    lane.open.set(id, { open, deadline });
  }

  #inline(open: Open): void {
    this.#answer(answerAsk(askOf(0, open)), open);
  }

  /** Ends every thread; later views are thought through inline. */
  stop(): void {
    for (const lane of this.#lanes) {
      lane.alive = false;
      this.#clear(lane);
      lane.thread.stop();
    }
  }

  /** Takes every think off a lane, with its deadline; gives those not cancelled. */
  #clear(lane: Lane): Open[] {
    const sent = [...lane.open.values()];
    lane.open.clear();
    for (const each of sent) each.deadline();
    return sent.map((each) => each.open).filter((open) => !open.cancelled);
  }

  /** A thread that has not answered in time is ended and taken for dead. */
  #overdue(lane: Lane): void {
    if (!lane.alive) return;
    lane.thread.stop();
    this.#failed(lane, `no answer in ${ANSWER_DEADLINE_MS / 1000} s`);
  }

  #freest(): Lane | null {
    let best: Lane | null = null;
    for (const lane of this.#lanes) if (lane.alive && (best === null || lane.open.size < best.open.size)) best = lane;
    return best;
  }

  #answer(reply: BotReply, open: Open): void {
    if ("failed" in reply) this.#log(`a bot failed to think: ${reply.failed}`);
    if (open.cancelled) return;
    if ("failed" in reply) open.done(null);
    else open.done(reply.action, reply.why);
  }

  #replied(lane: Lane, reply: BotReply): void {
    const sent = lane.open.get(reply.id);
    if (sent === undefined) return;
    lane.open.delete(reply.id);
    sent.deadline();
    this.#answer(reply, sent.open);
  }

  #failed(lane: Lane, why: string): void {
    if (!lane.alive) return;
    lane.alive = false;
    this.#log(`a bot thread stopped: ${why}`);
    for (const open of this.#clear(lane)) this.#send(open);
  }
}
