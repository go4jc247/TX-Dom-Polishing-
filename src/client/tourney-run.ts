// The bot tournament running in the background (R-099, John, 2026-12-15: "in settings have it run games in the
// background when idle"): its threads, how many by the level chosen in settings, each playing one mini game at a time
// and handed the next as it finishes (ui/tourney.ts picks which); paused whenever a bot of the page's own games is
// thinking, so play never waits on it; and the standings, kept in the device's storage.

import type { Job, Result, Test } from "../engine/ai/tournament.ts";
import type { OffDefTournament } from "./ui/offdef.ts";
import { freshOffDef, nextOffDefJob, offDefFrom, takeOffDef } from "./ui/offdef.ts";
import type { MatchJob, MatchResult } from "../engine/ai/bracket-match.ts";
import type { Thinker } from "../host/sources.ts";
import type { KeyValue } from "./net/local-store.ts";
import { readKey, writeKey } from "./net/local-store.ts";
import type { GameId } from "../engine/games.ts";
import { GAME_IDS } from "../engine/games.ts";
import type { Tournament } from "./ui/tourney.ts";
import { behind, resetGames, nextJob, playedGamesFrom, switchedGames, take, tournamentFrom } from "./ui/tourney.ts";
import type { TourneyReply, TourneyThread } from "./web/tourney-thread.ts";
import type { KeptGame } from "./ui/tourney-file.ts";
import { keptGame, tourneyFileName, tourneyFileText } from "./ui/tourney-file.ts";
import type { TourneyRecords } from "./net/tourney-records.ts";
import { zipText } from "./net/zip.ts";
import type { KeptGames } from "./screens/replay-view.ts";
import type { TourneyActions } from "./screens/tourney-view.ts";
import type { Finished, MyRating } from "./ui/my-rating.ts";
import { myRatingFrom, rated } from "./ui/my-rating.ts";

/** How hard it works: not at all; one thread resting as long as it plays; one thread; a thread per spare core. */
export const LEVELS = ["off", "light", "medium", "full"] as const;
export type Level = (typeof LEVELS)[number];

const LEVEL_KEY = "tx.tourney.level";
const STANDINGS_KEY = "tx.tourney";
const OFFDEF_KEY = "tx.tourney.offdef";
const TEST_KEY = "tx.tourney.test";
const MINE_KEY = "tx.tourney.mine";
const GAMES_KEY = "tx.tourney.games";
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

/** Where every finished mini game is kept in full (client/net/tourney-records.ts), and cleared by Reset. */
export interface GameKeeper {
  keep(game: GameId, kept: KeptGame): Promise<void>;
  clear(games: readonly GameId[]): Promise<void>;
}

interface Lane {
  readonly thread: TourneyThread;
  job: Job | null;
}

export class TourneyRun {
  #standings: Tournament;
  /** The offense-against-defense test's standings, kept apart from the ratings (ui/offdef.ts). */
  #offDef: OffDefTournament;
  /** What it tests (John, 2026-12-20: "you pick your game and then you pick what you're testing"). */
  #test: Test;
  #mine: MyRating;
  readonly #storage: KeyValue;
  readonly #start: () => TourneyThread | null;
  readonly #cores: number;
  #level: Level;
  /** The games it plays (John, 2026-12-20: skip the ones already played plenty). */
  #games: GameId[];
  #idle = true;
  #lanes: Lane[] = [];
  #savedAt = 0;
  readonly #watchers: (() => void)[] = [];
  /** The thread playing out tournament matches (R-103), whatever the level; started at the first match. */
  #matchThread: TourneyThread | null = null;
  readonly #matchDone = new Map<string, (result: MatchResult) => void>();

  /** Keeps every mini game in full, stamped with the app's version; none in tests. */
  readonly #keeper: { readonly store: GameKeeper; readonly version: string } | null;

  constructor(
    storage: KeyValue,
    start: () => TourneyThread | null,
    cores: number,
    keeper: { readonly store: GameKeeper; readonly version: string } | null = null,
  ) {
    this.#keeper = keeper;
    this.#storage = storage;
    this.#start = start;
    this.#cores = cores;
    this.#standings = tournamentFrom(readKey(storage, STANDINGS_KEY));
    this.#offDef = offDefFrom(readKey(storage, OFFDEF_KEY));
    this.#test = readKey(storage, TEST_KEY) === "offDef" ? "offDef" : "standard";
    this.#mine = myRatingFrom(readKey(storage, MINE_KEY));
    this.#level = levelFrom(readKey(storage, LEVEL_KEY));
    this.#games = playedGamesFrom(readKey(storage, GAMES_KEY));
    this.#restart();
  }

  get standings(): Tournament {
    return this.#standings;
  }

  get offDef(): OffDefTournament {
    return this.#offDef;
  }

  get test(): Test {
    return this.#test;
  }

  /** Switches what the tournament tests; the mini games under way stop and the new test's start. */
  set test(test: Test) {
    if (test === this.#test) return;
    this.#test = test;
    writeKey(this.#storage, TEST_KEY, test);
    this.save();
    this.#restart();
    this.#changed();
  }

  /** Your own rating in each game (R-101). */
  get mine(): MyRating {
    return this.#mine;
  }

  /** Counts a game you finished into your rating, once (`key` names the game). */
  rate(finished: Finished, key: string): void {
    const next = rated(this.#mine, finished, key);
    if (next === this.#mine) return;
    this.#mine = next;
    writeKey(this.#storage, MINE_KEY, JSON.stringify(next));
    this.#changed();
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

  /** The games the tournament plays. */
  get games(): readonly GameId[] {
    return this.#games;
  }

  /** Switches a game on or off; the last game left on stays on. Mini games of a game switched off stop. */
  setGame(game: GameId, on: boolean): void {
    const next = switchedGames(this.#games, game, on);
    if (next.length === this.#games.length) return;
    this.#games = next;
    writeKey(this.#storage, GAMES_KEY, JSON.stringify(next));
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

  /**
   * Plays out a tournament match between bots (R-103) on a thread of its own, whatever the level, and hands `done` its
   * result; false where no thread can start.
   */
  match(job: MatchJob, done: (result: MatchResult) => void): boolean {
    this.#matchThread ??= this.#startMatches();
    if (this.#matchThread === null) return false;
    this.#matchDone.set(job.id, done);
    this.#matchThread.post({ t: "match", match: job });
    return true;
  }

  #startMatches(): TourneyThread | null {
    const thread = this.#start();
    if (thread === null) return null;
    thread.listen(
      (reply) => {
        if (reply.t !== "match") return;
        const done = this.#matchDone.get(reply.result.id);
        this.#matchDone.delete(reply.result.id);
        done?.(reply.result);
      },
      () => {
        thread.stop();
        this.#matchThread = null;
      },
    );
    if (!this.#idle) thread.post({ t: "pause" });
    return thread;
  }

  /** The page's bots are idle (true) or thinking (false): the tournament plays only while they are idle. */
  idle(on: boolean): void {
    if (on === this.#idle) return;
    this.#idle = on;
    this.#matchThread?.post({ t: on ? "resume" : "pause" });
    for (const lane of this.#lanes) lane.thread.post({ t: on ? "resume" : "pause" });
    this.#changed();
  }

  /** Calls `fn` after every change: a mini game done, the level changed, a pause. */
  watch(fn: () => void): void {
    this.#watchers.push(fn);
  }

  /** Starts the standings of `games` again (every game when none is given), keeping the others. */
  reset(games: readonly GameId[] = GAME_IDS): void {
    this.#standings = resetGames(this.#standings, games);
    const fresh = freshOffDef();
    for (const g of games) this.#offDef[g] = fresh[g];
    void this.#keeper?.store.clear(games);
    this.#restart();
    this.save();
    this.#changed();
  }

  /** Writes the standings to storage now. */
  save(): void {
    this.#savedAt = Date.now();
    writeKey(this.#storage, STANDINGS_KEY, JSON.stringify(this.#standings));
    writeKey(this.#storage, OFFDEF_KEY, JSON.stringify(this.#offDef));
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
    if (this.#test === "offDef") {
      const least = (a: GameId, g: GameId): GameId => (this.#offDef[g].games < this.#offDef[a].games ? g : a);
      const game = this.#games.reduce(least, this.#games[0] ?? "tn51");
      lane.job = nextOffDefJob(this.#offDef, game);
    } else {
      const game = behind(this.#standings, playing, this.#games);
      lane.job = nextJob(this.#standings, game, playing, Math.random);
    }
    lane.thread.post({ t: "job", job: lane.job });
  }

  #replied(lane: Lane, reply: TourneyReply): void {
    if (!this.#lanes.includes(lane) || reply.t === "match") return;
    if (reply.t === "done") this.#done(reply.result);
    lane.job = null;
    this.#feed(lane);
  }

  #done(result: Result): void {
    if (result.kind === "offDef") takeOffDef(this.#offDef, result);
    else take(this.#standings, result);
    if (this.#keeper !== null) void this.#keeper.store.keep(result.game, keptGame(result, this.#keeper.version));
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

/** What the tournament's screen shows and changes, from the tournament running. */
export function tourneyActions(
  run: TourneyRun,
  records: TourneyRecords,
  site: { readonly version: string; readonly label: string },
): TourneyActions {
  const kept = async (): Promise<KeptGames> => {
    const [t42, tn51, moon] = await Promise.all([records.all("t42"), records.all("tn51"), records.all("moon")]);
    return { t42, tn51, moon };
  };
  const actions: Omit<TourneyActions, "test" | "setTest" | "offDef"> = {
    keptGames: kept,
    async gamesFile() {
      const now = Date.now();
      const text = tourneyFileText(await kept(), site.label === "" ? site.version : site.label, now);
      return { bytes: await zipText(tourneyFileName(now, "txt"), text), name: tourneyFileName(now, "zip") };
    },
    get standings() {
      return run.standings;
    },
    get mine() {
      return run.mine;
    },
    get level() {
      return LEVELS.indexOf(run.level);
    },
    setLevel: (level) => {
      run.level = LEVELS[level] ?? ("off" satisfies Level);
    },
    get games() {
      return run.games;
    },
    setGame: (game, on) => run.setGame(game, on),
    get threads() {
      return run.threads;
    },
    get paused() {
      return run.paused;
    },
    reset: (games) => run.reset(games),
    watch: (fn) => run.watch(fn),
  };
  // The test's getters copied as getters, so they read the tournament live (a spread would freeze them).
  const live: PropertyDescriptorMap = Object.getOwnPropertyDescriptors(testActions(run));
  return Object.defineProperties(actions, live) as TourneyActions;
}

/** The screen's test choice and the offense-against-defense standings, from the tournament running. */
function testActions(run: TourneyRun): Pick<TourneyActions, "test" | "setTest" | "offDef"> {
  return {
    get test() {
      return run.test;
    },
    setTest: (test) => {
      run.test = test;
    },
    get offDef() {
      return run.offDef;
    },
  };
}
