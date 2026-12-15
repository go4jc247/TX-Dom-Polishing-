// The tournament you play in (R-103), kept on the device: started from a setup, its bot tables played out on the
// tournament's match thread (tourney-run.ts), and your own tables played as single-player games, whose ends app.ts
// hands here. Every result goes into the bracket (ui/bracket.ts), which draws the next round when one is over.

import type { GameEvent, SeatView } from "../engine/games.ts";
import type { MatchResult } from "../engine/ai/bracket-match.ts";
import { CHARACTERS } from "../engine/ai/characters.ts";
import type { KeyValue } from "./net/local-store.ts";
import { readKey, writeKey } from "./net/local-store.ts";
import type { Bracket, Pending, Setup } from "./ui/bracket.ts";
import { bracketFrom, newBracket, pending, record, resultAt, seatsAt, YOU, yourNext } from "./ui/bracket.ts";
import type { TourneyRun } from "./tourney-run.ts";

const BRACKET_KEY = "tx.bracket";
/** Your table being played, kept too, so a game resumed after the page reloads still counts. */
const LIVE_KEY = "tx.bracket.live";

/** Your table being played: where it is in the bracket, its room once made, and the bids each seat made so far. */
interface Live {
  readonly at: Pending;
  readonly seed: number;
  code: string | null;
  readonly made: number[];
}

/** What starting your table needs: each seat's character id, null for yours, and the marks to play to. */
export interface YourTable {
  readonly bots: readonly (string | null)[];
  readonly target: number;
}

export class BracketRun {
  readonly #storage: KeyValue;
  readonly #tourney: TourneyRun;
  #bracket: Bracket | null;
  #live: Live | null = null;
  readonly #queued = new Set<string>();
  readonly #watchers: (() => void)[] = [];

  constructor(storage: KeyValue, tourney: TourneyRun) {
    this.#storage = storage;
    this.#tourney = tourney;
    this.#bracket = bracketFrom(readKey(storage, BRACKET_KEY));
    this.#live = liveFrom(readKey(storage, LIVE_KEY));
    this.#schedule();
  }

  get bracket(): Bracket | null {
    return this.#bracket;
  }

  /** Bot tables still being played out. */
  get botsPlaying(): number {
    return this.#queued.size;
  }

  watch(fn: () => void): void {
    this.#watchers.push(fn);
  }

  /** A new tournament from `setup`, rated from the bot tournament's standings and your own rating. */
  start(setup: Setup): void {
    const t = this.#tourney;
    const rating = (c: number): number => t.standings[setup.game].rating[c] ?? 1500;
    this.#bracket = newBracket(setup, rating, t.mine.ratings[setup.game].rating, Math.random);
    this.#live = null;
    this.#queued.clear();
    this.#save();
  }

  /** Gives the tournament up. */
  quit(): void {
    this.#bracket = null;
    this.#live = null;
    this.#queued.clear();
    this.#save();
  }

  /** Your next table, as a single-player game to start; null when you have none. Marks it as being played. */
  playYours(): YourTable | null {
    const b = this.#bracket;
    const at = b === null ? null : yourNext(b);
    if (b === null || at === null) return null;
    const seats = seatsAt(b, at);
    this.#live = { at, seed: b.seed, code: null, made: seats.map(() => 0) };
    this.#keepLive();
    const bots = seats.map((c) => (c === YOU ? null : (CHARACTERS[c]?.id ?? null)));
    return { bots, target: b.target };
  }

  /**
   * A change of the single-player game: the room your table is played in, each bid made, and its end, which goes into
   * the bracket. True when your table just ended.
   */
  seen(view: SeatView | null, code: string | null, events: readonly GameEvent[]): boolean {
    const live = this.#live;
    const b = this.#bracket;
    if (live === null || b === null || code === null || view === null || live.seed !== b.seed) return false;
    if (!this.#bound(live, code)) return false;
    this.#countMade(live, events);
    if (view.phase !== "gameOver" || view.winner === null) return false;
    const scores = view.game === "moon" ? view.scores : view.marks;
    this.#live = null;
    this.#record(live.at, resultAt(b, live.at, { winner: view.winner, scores, bidsMade: live.made }));
    return true;
  }

  /** Whether `code` is your table's room: the first room seen after Play is. */
  #bound(live: Live, code: string): boolean {
    if (live.code === null) {
      live.code = code;
      this.#keepLive();
    }
    return live.code === code;
  }

  #countMade(live: Live, events: readonly GameEvent[]): void {
    let any = false;
    for (const e of events)
      if (e.type === "handEnded" && "made" in e.result && e.result.made) {
        live.made[e.result.bidder] = (live.made[e.result.bidder] ?? 0) + 1;
        any = true;
      }
    if (any) this.#keepLive();
  }

  #keepLive(): void {
    writeKey(this.#storage, LIVE_KEY, this.#live === null ? "" : JSON.stringify(this.#live));
  }

  #record(at: Pending, result: ReturnType<typeof resultAt>): void {
    const b = this.#bracket;
    if (b === null) return;
    this.#bracket = record(b, at, result);
    this.#save();
  }

  /** Hands each bot table still to play to the match thread, once. */
  #schedule(): void {
    const b = this.#bracket;
    if (b === null) return;
    for (const at of pending(b)) {
      const id = `${b.seed}:${at.round}:${at.table}`;
      const who = b.rounds[at.round]?.tables[at.table]?.who ?? [];
      if (who.includes(0) || this.#queued.has(id)) continue;
      const job = {
        game: b.game,
        id,
        seed: b.seed + at.round * 101 + at.table,
        seats: seatsAt(b, at),
        target: b.target,
      };
      if (this.#tourney.match(job, (r) => this.#botDone(at, id, r))) this.#queued.add(id);
    }
  }

  #botDone(at: Pending, id: string, r: MatchResult): void {
    this.#queued.delete(id);
    const b = this.#bracket;
    if (b === null || !id.startsWith(`${b.seed}:`)) return;
    const ended =
      r.kind === "moon"
        ? { winner: r.winner, scores: r.scores, bidsMade: r.bidsMade }
        : { winner: r.winner, scores: r.marks, bidsMade: [] };
    this.#record(at, resultAt(b, at, ended));
  }

  #save(): void {
    this.#keepLive();
    writeKey(this.#storage, BRACKET_KEY, this.#bracket === null ? "" : JSON.stringify(this.#bracket));
    this.#schedule();
    for (const fn of this.#watchers) fn();
  }
}

function liveFrom(text: string | null): Live | null {
  if (text === null || text === "") return null;
  try {
    const live = JSON.parse(text) as Partial<Live>;
    const ok = typeof live.seed === "number" && Array.isArray(live.made) && typeof live.at?.round === "number";
    return ok ? (live as Live) : null;
  } catch {
    return null;
  }
}
