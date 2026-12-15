// The bot tournament running in the background (R-099, John, 2026-12-15: "in settings have it run games in the
// background when idle"): its threads, how many by the level chosen in settings, each playing one mini game at a time
// and handed the next as it finishes (ui/tourney.ts picks which); paused whenever a bot of the page's own games is
// thinking, so play never waits on it; and the standings, kept in the device's storage.

import type { Job, Result } from "../engine/ai/tournament.ts";
import type { Thinker } from "../host/sources.ts";
import type { KeyValue } from "./net/local-store.ts";
import { readKey, writeKey } from "./net/local-store.ts";
import type { Tournament } from "./ui/tourney.ts";
import { behind, freshTournament, nextJob, take, tournamentFrom } from "./ui/tourney.ts";
import type { TourneyReply, TourneyThread } from "./web/tourney-thread.ts";

/** How hard it works: not at all; one thread resting as long as it plays; one thread; a thread per spare core. */
export const LEVELS = ["off", "light", "medium", "full"] as const;
export type Level = (typeof LEVELS)[number];

const LEVEL_KEY = "tx.tourney.level";
const STANDINGS_KEY = "tx.tourney";
/** The standings are written to storage at most this often, and when the page goes away. */
const SAVE_MS = 10_000;
/** The most threads Full starts. */
const MAX_THREADS = 4;

/**
 * `thinker`, telling `busy` when its first think starts (true) and its last ends or is cancelled (false): the page's
 * bots and the Hint, which the tournament gives way to.
 */
export function watched(thinker: Thinker, busy: (on: boolean) => void): Thinker {
  let open = 0;
  return {
    think(view, done, character) {
      let finished = false;
      const end = (): void => {
        if (finished) return;
        finished = true;
        open -= 1;
        if (open === 0) busy(false);
      };
      open += 1;
      if (open === 1) busy(true);
      const cancel = thinker.think(
        view,
        (action, why) => {
          end();
          done(action, why);
        },
        character,
      );
      return () => {
        end();
        cancel();
      };
    },
  };
}

const levelFrom = (text: string | null): Level => LEVELS.find((l) => l === text) ?? "off";

interface Lane {
  readonly thread: TourneyThread;
  job: Job | null;
}

export class TourneyRun {
  #standings: Tournament;
  readonly #storage: KeyValue;
  readonly #start: () => TourneyThread | null;
  readonly #cores: number;
  #level: Level;
  #idle = true;
  #lanes: Lane[] = [];
  #savedAt = 0;
  readonly #watchers: (() => void)[] = [];

  constructor(storage: KeyValue, start: () => TourneyThread | null, cores: number) {
    this.#storage = storage;
    this.#start = start;
    this.#cores = cores;
    this.#standings = tournamentFrom(readKey(storage, STANDINGS_KEY));
    this.#level = levelFrom(readKey(storage, LEVEL_KEY));
    this.#restart();
  }

  get standings(): Tournament {
    return this.#standings;
  }

  get level(): Level {
    return this.#level;
  }

  set level(level: Level) {
    this.#level = level;
    writeKey(this.#storage, LEVEL_KEY, level);
    this.#restart();
    this.#changed();
  }

  /** Threads playing now; none when off, or where no thread can start. */
  get threads(): number {
    return this.#lanes.length;
  }

  /** Waiting for the page's bots to finish thinking. */
  get paused(): boolean {
    return !this.#idle && this.#lanes.length > 0;
  }

  /** The page's bots are idle (true) or thinking (false): the tournament plays only while they are idle. */
  idle(on: boolean): void {
    if (on === this.#idle) return;
    this.#idle = on;
    for (const lane of this.#lanes) lane.thread.post({ t: on ? "resume" : "pause" });
    this.#changed();
  }

  /** Calls `fn` after every change: a mini game done, the level changed, a pause. */
  watch(fn: () => void): void {
    this.#watchers.push(fn);
  }

  /** Starts the standings again. */
  reset(): void {
    this.#standings = freshTournament();
    this.#restart();
    this.save();
    this.#changed();
  }

  /** Writes the standings to storage now. */
  save(): void {
    this.#savedAt = Date.now();
    writeKey(this.#storage, STANDINGS_KEY, JSON.stringify(this.#standings));
  }

  #restart(): void {
    for (const lane of this.#lanes) lane.thread.stop();
    this.#lanes = [];
    const wanted = { off: 0, light: 1, medium: 1, full: Math.max(1, Math.min(MAX_THREADS, this.#cores - 1)) };
    for (let k = 0; k < wanted[this.#level]; k++) {
      const thread = this.#start();
      if (thread === null) break;
      const lane: Lane = { thread, job: null };
      thread.listen(
        (reply) => this.#replied(lane, reply),
        () => this.#dropped(lane),
      );
      thread.post({ t: "light", on: this.#level === "light" });
      if (!this.#idle) thread.post({ t: "pause" });
      this.#lanes.push(lane);
      this.#feed(lane);
    }
  }

  #feed(lane: Lane): void {
    const playing = this.#lanes.flatMap((l) => (l.job === null ? [] : [l.job]));
    const game = behind(this.#standings, playing);
    lane.job = nextJob(this.#standings, game, playing, Math.random);
    lane.thread.post({ t: "job", job: lane.job });
  }

  #replied(lane: Lane, reply: TourneyReply): void {
    if (!this.#lanes.includes(lane)) return;
    if (reply.t === "done") this.#done(reply.result);
    lane.job = null;
    this.#feed(lane);
  }

  #done(result: Result): void {
    take(this.#standings, result);
    if (Date.now() - this.#savedAt > SAVE_MS) this.save();
    this.#changed();
  }

  /** A thread that died is dropped; the others play on. */
  #dropped(lane: Lane): void {
    lane.thread.stop();
    this.#lanes = this.#lanes.filter((l) => l !== lane);
    this.#changed();
  }

  #changed(): void {
    for (const fn of this.#watchers) fn();
  }
}
