// The game history (John, 2026-12-13: "an unlimited history ... a real way of seeing how the bots actually played"):
// every game as one entry, to keep and to read back later, saved again as each round ends (John, 2026-12-14). An entry says who sat where (a player with their
// name, hidden tag and device; a bot with how it plays and the app's version), every move with who made it (a bot's
// moves, also those it made covering a dropped player, with the bot's reasons, basic and advanced), every hand's deal,
// and the score. `HistoryStore` wraps a room store: it passes every save on and hands each game to `keep` as each
// round ends, never while one is played (its reasons tell of the hands). Where the entries are kept is the platform's: the page's IndexedDB, the server's files.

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

/**
 * One game as kept in the history: saved again as each round ends, so the rounds played are there to check the bots'
 * logic before the game is over (John, 2026-12-14: "it's about a round to see the logic").
 */
export interface HistoryEntry {
  readonly id: string;
  /** The app's version when the game was played: the bots' version too. */
  readonly version: string;
  /** When the entry was last saved: the end of the game, or of its latest round while it goes on. */
  readonly endedAt: string;
  /** Whether the game is over; while it isn't, the entry holds the rounds finished so far. */
  readonly finished: boolean;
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
  /** Each bot bidder's read of a team-mate's signal, checked against the deal at the hand's end (R-087). */
  readonly reads: readonly ReadCheck[];
}

/** A bidder's belief that a team-mate holds a double, and whether the team-mate did, in the team-mate's words. */
export interface ReadCheck {
  readonly hand: number;
  readonly bidder: string;
  readonly teamMate: string;
  readonly double: string;
  readonly chance: number;
  readonly right: boolean;
  readonly said: string;
}

/** A belief noted in a bot's reasons (engine/ai/lead-read.ts), if `detail` holds one. */
function beliefIn(detail: Readonly<Record<string, unknown>>): { seat: Seat; double: string; chance: number } | null {
  const b = detail.belief as { seat?: unknown; double?: unknown; chance?: unknown } | undefined;
  if (b === undefined || typeof b.seat !== "number" || typeof b.double !== "string" || typeof b.chance !== "number")
    return null;
  return { seat: b.seat as Seat, double: b.double, chance: b.chance };
}

/** A belief checked against the hand's deal, in the team-mate's words. */
function checked(
  handNo: number,
  bidder: Seat,
  belief: { seat: Seat; double: string; chance: number },
  held: boolean,
): ReadCheck {
  const double = `${belief.double[0]}-${belief.double[1]}`;
  const said = held ? `I had the ${double}: you were right` : `I didn't have the ${double}: you were wrong`;
  const teamMate = `P${belief.seat + 1}`;
  return {
    hand: handNo,
    bidder: `P${bidder + 1}`,
    teamMate,
    double,
    chance: belief.chance,
    right: held,
    said: `${teamMate}: ${said}`,
  };
}

/** Every bidder's read in `moves`, each once a hand, checked against that hand's deal. */
export function readChecks(moves: readonly Move[], deals: readonly Deal[]): ReadCheck[] {
  const checks: ReadCheck[] = [];
  const seen = new Set<string>();
  let hand = 0;
  for (const move of moves) {
    if ("deal" in move) hand += 1;
    const deal = deals[hand];
    if ("deal" in move || deal === undefined) continue;
    const beliefs = (move.why?.advanced ?? []).flatMap((step) => beliefIn(step.detail) ?? []);
    for (const belief of beliefs) {
      const key = `${hand} ${move.seat} ${belief.seat} ${belief.double}`;
      if (seen.has(key)) continue;
      seen.add(key);
      checks.push(
        checked(deal.handNo, move.seat, belief, (deal.hands[belief.seat] ?? []).includes(belief.double as never)),
      );
    }
  }
  return checks;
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

/** Whether `match` is between rounds or over: every move it holds belongs to a finished round. */
export function roundsFinished(match: Match | null): match is Match {
  return match !== null && (match.game.phase === "handOver" || match.game.phase === "gameOver");
}

/**
 * The entry for `rec`'s game once a round or the game is over; null while a round is played (its moves tell of the
 * hands), or when its deals can't be played again.
 */
export function historyEntry(rec: RoomRecord, place: HistoryPlace): HistoryEntry | null {
  const match = rec.match;
  if (!roundsFinished(match)) return null;
  const firstEvent = firstEventOf(match);
  const start = { game: rec.game, options: rec.options, seed: match.seed, firstEvent };
  const deals = replayDeals(start, match.moves);
  if (typeof deals === "string") return null;
  return {
    id: historyId(rec.code, match.seed),
    version: place.version,
    endedAt: new Date(place.now()).toISOString(),
    finished: match.game.phase === "gameOver",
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
    reads: readChecks(match.moves, deals),
  };
}

/** A room store that also hands each game to `keep` as each of its rounds ends, once a round. */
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
    if (!roundsFinished(match)) return;
    const id = `${historyId(record.code, match.seed)} ${match.moves.length} ${match.game.phase}`;
    if (this.#kept.has(id)) return;
    this.#kept.add(id);
    const entry = historyEntry(record, this.#place);
    if (entry !== null) this.#keep(entry);
  }

  remove(code: string): void {
    this.#inner.remove(code);
  }
}
