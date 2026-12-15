// A room as it is kept on disk: its record, with the match cut down to the first seed and the moves. Loading checks
// every field and replays the match through the engine, so a damaged file or one from older rules is refused whole
// rather than loaded half right.

import type { GameId, Options } from "../engine/games.ts";
import { GAMES, isGameId } from "../engine/games.ts";
import type { Seed } from "../engine/rng.ts";
import { isSeed } from "../engine/rng.ts";
import type { PerSeat, Seat, SeatRing } from "../engine/seats.ts";
import { isSeatAt } from "../engine/seats.ts";
import { JOIN_CODE_PATTERN, NAME_MAX, parseWho, TOKEN_PATTERN } from "../protocol/parse.ts";
import type { Why } from "../engine/ai/why.ts";
import type { Match, MoveNote, SavedMove } from "./match.ts";
import { firstEventOf, replayMatch } from "./match.ts";
import type { Player, RoomRecord } from "./room-record.ts";
import type { Series, SeriesOffer } from "./series.ts";

/**
 * Bumped when the saved form changes. Format 2 names the room's game; a format-1 file is a Texas 42 room. Format 2
 * later gained `emptySince`, which older code ignores: a file without it loads as a room someone was connected to.
 * It later gained Texas Moon's best-of match and offer (`series`, `offer`): a file without them has none. And later
 * each seat's bot character (`bots`, R-098): a file without it plays The Professor everywhere.
 */
export const SAVED_FORMAT = 2;
const TEXAS_42_ONLY_FORMAT = 1;

export interface SavedMatch {
  readonly seed: Seed;
  readonly firstEvent: number;
  readonly moves: readonly SavedMove[];
}

/**
 * Who sits where in a room, since when nobody has been connected, and any best-of match: the part of the record that
 * is not the game, its options or the match.
 */
interface Seating {
  readonly leader: Seat | null;
  readonly players: PerSeat<Player | null>;
  readonly ready: readonly Seat[];
  readonly emptySince: number | null;
  /** Texas Moon's best-of match and offer. */
  readonly series: Series | null;
  readonly offer: SeriesOffer | null;
  /** Each seat's bot character (R-098). */
  readonly bots?: PerSeat<string | null>;
}

export interface SavedRoom extends Seating {
  readonly format: typeof SAVED_FORMAT;
  readonly code: string;
  readonly game: GameId;
  readonly options: Options;
  readonly match: SavedMatch | null;
}

type Fields = Readonly<Record<string, unknown>>;

function isFields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function saveMatch(match: Match): SavedMatch {
  return { seed: match.seed, firstEvent: firstEventOf(match), moves: match.moves };
}

export function toSaved(rec: RoomRecord): SavedRoom {
  const { code, game, options, leader, players, ready, emptySince, series, offer } = rec;
  const match = rec.match && saveMatch(rec.match);
  const saved: SavedRoom = {
    format: SAVED_FORMAT,
    code,
    game,
    options,
    leader,
    players,
    ready,
    match,
    emptySince,
    series,
    offer,
  };
  return rec.bots === undefined ? saved : { ...saved, bots: rec.bots };
}

/** Since when nobody was connected: null when the file doesn't say (it was written before rooms kept it). */
function loadEmptySince(value: unknown): number | null | undefined {
  if (value === undefined || value === null) return null;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function loadPlayer(value: unknown): Player | null | string {
  if (value === null) return null;
  if (!isFields(value)) return "a player is not an object";
  const { name, token, covered } = value;
  if (typeof name !== "string" || name.length === 0 || name.length > NAME_MAX) return "a player's name is wrong";
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return "a player's token is wrong";
  if (typeof covered !== "boolean") return "a player's covered mark is wrong";
  const who = parseWho(value.who);
  return who === undefined ? { name, token, covered } : { name, token, covered, who };
}

function loadPlayers(value: unknown, ring: SeatRing): PerSeat<Player | null> | string {
  if (!Array.isArray(value) || value.length !== ring.seats) return `players must be ${ring.seats} seats`;
  const loaded = value.map(loadPlayer);
  const problem = loaded.find((p) => typeof p === "string");
  if (problem !== undefined) return problem;
  return loaded.filter((p) => typeof p !== "string");
}

function loadSeats(value: unknown, ring: SeatRing): readonly Seat[] | null {
  return Array.isArray(value) && value.every((seat) => isSeatAt(ring, seat)) ? value : null;
}

function loadSeating(raw: Fields, ring: SeatRing): Seating | string {
  const players = loadPlayers(raw.players, ring);
  if (typeof players === "string") return players;
  const leader = raw.leader === null ? null : isSeatAt(ring, raw.leader) ? raw.leader : undefined;
  if (leader === undefined || (leader !== null && players[leader] === null)) return "the leader is not a player";
  const ready = loadSeats(raw.ready, ring);
  if (ready === null) return "the ready seats are wrong";
  const emptySince = loadEmptySince(raw.emptySince);
  if (emptySince === undefined) return "the time the room emptied is wrong";
  const best = loadSeries(raw, ring);
  return typeof best === "string" ? best : { leader, players, ready, emptySince, ...best, ...loadBots(raw.bots, ring) };
}

/** Each seat's bot character; none kept when the file has none or they are not a list of ids. */
function loadBots(value: unknown, ring: SeatRing): { bots?: PerSeat<string | null> } {
  if (!Array.isArray(value) || value.length !== ring.seats) return {};
  return value.every((id) => id === null || typeof id === "string") ? { bots: value as (string | null)[] } : {};
}

function loadMove(value: unknown, ring: SeatRing): SavedMove | null {
  if (!isFields(value)) return null;
  if (isSeed(value.deal)) return { deal: value.deal };
  if (!isSeatAt(ring, value.seat) || value.action === undefined) return null;
  return { seat: value.seat, action: value.action, ...savedNote(value) };
}

/** A move's note as saved: a bot's mark and its reasons, kept as they were written (match.ts). */
function savedNote(value: Readonly<Record<string, unknown>>): MoveNote {
  const by = value.by === "bot" ? { by: "bot" as const } : {};
  const why = value.why;
  const fine = isFields(why) && typeof why.basic === "string" && Array.isArray(why.advanced);
  return fine ? { ...by, why: why as unknown as Why } : by;
}

function loadMatch(value: unknown, game: GameId, options: Options): Match | null | string {
  if (value === null) return null;
  if (!isFields(value)) return "the match is not an object";
  const { seed, firstEvent, moves } = value;
  if (!isSeed(seed)) return "the match's seed is wrong";
  if (typeof firstEvent !== "number" || !Number.isSafeInteger(firstEvent) || firstEvent < 0) {
    return "the match's first event number is wrong";
  }
  if (!Array.isArray(moves)) return "the match's moves are not a list";
  const loaded = moves.map((move) => loadMove(move, GAMES[game].seatRing));
  if (loaded.includes(null)) return "a move is not a seat's action or a deal";
  return replayMatch(
    { game, options, seed, firstEvent },
    loaded.filter((m) => m !== null),
  );
}

/** The game a saved room plays: the one it names, or Texas 42 for a file from before there was a choice. */
function gameOf(raw: Fields): unknown {
  return raw.format === TEXAS_42_ONLY_FORMAT ? "t42" : raw.game;
}

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

function isSeries(value: unknown, seats: number): value is Series {
  if (!isFields(value) || !isCount(value.target)) return false;
  const { wins } = value;
  return Array.isArray(wins) && wins.length === seats && wins.every(isCount);
}

function loadOffer(value: unknown, ring: SeatRing): SeriesOffer | null | string {
  if (value === undefined || value === null) return null;
  const agreed = isFields(value) ? loadSeats(value.agreed, ring) : null;
  if (!isFields(value) || !isCount(value.target) || agreed === null) return "the best-of offer is wrong";
  return { target: value.target, agreed };
}

/** The best-of match and offer saved with a room: none when the file has none (written before rooms kept them). */
function loadSeries(raw: Fields, ring: SeatRing): Pick<RoomRecord, "series" | "offer"> | string {
  const series = raw.series ?? null;
  if (series !== null && !isSeries(series, ring.seats)) return "the best-of match is wrong";
  const offer = loadOffer(raw.offer, ring);
  return typeof offer === "string" ? offer : { series, offer };
}

/** A room from its saved JSON, or why it can't be loaded. */
export function fromSaved(raw: unknown): RoomRecord | string {
  if (!isFields(raw)) return "not an object";
  if (raw.format !== SAVED_FORMAT && raw.format !== TEXAS_42_ONLY_FORMAT) {
    return `saved in format ${String(raw.format)}, not ${SAVED_FORMAT}`;
  }
  const game = gameOf(raw);
  if (!isGameId(game)) return "the game is wrong";
  const { code } = raw;
  if (typeof code !== "string" || !JOIN_CODE_PATTERN.test(code)) return "the join code is wrong";
  const options = GAMES[game].parseOptions(raw.options);
  if (typeof options === "string") return options;
  const seating = loadSeating(raw, GAMES[game].seatRing);
  if (typeof seating === "string") return seating;
  const match = loadMatch(raw.match, game, options);
  if (typeof match === "string") return match;
  return { code, game, options, ...seating, match };
}
