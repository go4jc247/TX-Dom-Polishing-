// The game history (John, 2026-12-13: "an unlimited history ... a real way of seeing how the bots actually played"):
// every finished game as one entry, to keep and to read back later. An entry says who sat where (a player with their
// name, hidden tag and device; a bot with how it plays and the app's version), every move with who made it (a bot's
// moves, also those it made covering a dropped player, with the bot's reasons, basic and advanced), every hand's deal,
// and the final score. `HistoryStore` wraps a room store: it passes every save on and hands each game to `keep` once,
// when it ends. Where the entries are kept is the platform's: the page's IndexedDB, the server's files.

import { BOT_PROFILES } from "../engine/ai/bot.ts";
import type { GameId, Options } from "../engine/games.ts";
import { GAMES } from "../engine/games.ts";
import type { Seed } from "../engine/rng.ts";
import type { Seat } from "../engine/seats.ts";
import { seatsOf } from "../engine/seats.ts";
import type { PlayerWho } from "../protocol/messages.ts";
import type { Deal, Match, Move } from "./match.ts";
import { firstEventOf, replayDeals } from "./match.ts";
import type { RoomRecord } from "./room-record.ts";
import type { RoomStore } from "./sources.ts";

/** Who sat in a seat: a player, or a bot. */
export type HistorySeat =
  | {
      readonly seat: Seat;
      readonly label: string;
      readonly kind: "human";
      readonly name: string;
      readonly tag: string | null;
      readonly device: string | null;
    }
  | { readonly seat: Seat; readonly label: string; readonly kind: "bot"; readonly bot: string };

/** One finished game, as kept in the history. */
export interface HistoryEntry {
  readonly id: string;
  /** The app's version when the game was played: the bots' version too. */
  readonly version: string;
  readonly endedAt: string;
  /** Played alone against the bots on the page, or online in a room. */
  readonly where: "single" | "online";
  readonly code: string;
  readonly game: GameId;
  readonly options: Options;
  readonly seats: readonly HistorySeat[];
  readonly seed: Seed;
  readonly firstEvent: number;
  readonly moves: readonly Move[];
  readonly deals: readonly Deal[];
  /** The final score: Texas 42 and Tennessee 51's marks by team, Texas Moon's points by seat, and the winner. */
  readonly final: Readonly<Record<string, unknown>>;
}

/** What an entry needs from outside the room: the app's version, where it was played, and the time now. */
export interface HistoryPlace {
  readonly version: string;
  readonly where: HistoryEntry["where"];
  readonly now: () => number;
}

/** A game's id in the history: its room and first seed, the same however often the room is saved. */
export function historyId(code: string, seed: Seed): string {
  return `${code}-${seed.map((n) => n.toString(16).padStart(8, "0")).join("")}`;
}

function seatOf(rec: RoomRecord, seat: Seat): HistorySeat {
  const label = `P${seat + 1}`;
  const player = rec.players[seat] ?? null;
  if (player === null) return { seat, label, kind: "bot", bot: BOT_PROFILES[rec.game] };
  const who: PlayerWho | undefined = player.who;
  return { seat, label, kind: "human", name: player.name, tag: who?.tag ?? null, device: who?.device ?? null };
}

function finalOf(match: Match): Readonly<Record<string, unknown>> {
  const state = match.game;
  return "scores" in state
    ? { scores: state.scores, winner: state.winner }
    : { marks: state.marks, winner: state.winner };
}

/** The entry for `rec`'s game once it is over; null before then, or when its deals can't be played again. */
export function historyEntry(rec: RoomRecord, place: HistoryPlace): HistoryEntry | null {
  const match = rec.match;
  if (match === null || match.game.phase !== "gameOver") return null;
  const firstEvent = firstEventOf(match);
  const start = { game: rec.game, options: rec.options, seed: match.seed, firstEvent };
  const deals = replayDeals(start, match.moves);
  if (typeof deals === "string") return null;
  return {
    id: historyId(rec.code, match.seed),
    version: place.version,
    endedAt: new Date(place.now()).toISOString(),
    where: place.where,
    code: rec.code,
    game: rec.game,
    options: rec.options,
    seats: seatsOf(GAMES[rec.game].seatRing).map((seat) => seatOf(rec, seat)),
    seed: match.seed,
    firstEvent,
    moves: match.moves,
    deals,
    final: finalOf(match),
  };
}

/** A room store that also hands each finished game to `keep`, once. */
export class HistoryStore implements RoomStore {
  readonly #inner: RoomStore;
  readonly #place: HistoryPlace;
  readonly #keep: (entry: HistoryEntry) => void;
  readonly #kept = new Set<string>();

  constructor(inner: RoomStore, place: HistoryPlace, keep: (entry: HistoryEntry) => void) {
    this.#inner = inner;
    this.#place = place;
    this.#keep = keep;
  }

  save(record: RoomRecord): void {
    this.#inner.save(record);
    const match = record.match;
    if (match === null || match.game.phase !== "gameOver") return;
    const id = historyId(record.code, match.seed);
    if (this.#kept.has(id)) return;
    this.#kept.add(id);
    const entry = historyEntry(record, this.#place);
    if (entry !== null) this.#keep(entry);
  }

  remove(code: string): void {
    this.#inner.remove(code);
  }
}
