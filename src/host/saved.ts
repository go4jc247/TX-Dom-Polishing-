// A room as it is kept on disk: its record, with the match cut down to the first seed and the moves. Loading checks
// every field and replays the match through the engine, so a damaged file or one from older rules is refused whole
// rather than loaded half right.

import type { Seed } from "../engine/rng.ts";
import { isSeed } from "../engine/rng.ts";
import type { PerSeat, Seat } from "../engine/seats.ts";
import { isSeatAt } from "../engine/seats.ts";
import { TABLE } from "../engine/t42/table.ts";
import type { Options } from "../engine/t42/options.ts";
import { parseOptions } from "../engine/t42/options.ts";
import { JOIN_CODE_PATTERN, NAME_MAX, TOKEN_PATTERN } from "../protocol/parse.ts";
import type { Match, SavedMove } from "./match.ts";
import { firstEventOf, replayMatch } from "./match.ts";
import type { Player, RoomRecord } from "./room-record.ts";

/** Bumped when the saved form changes; a file in another format is refused. */
export const SAVED_FORMAT = 1;

export interface SavedMatch {
  readonly seed: Seed;
  readonly firstEvent: number;
  readonly moves: readonly SavedMove[];
}

/** Who sits where in a room: the part of the record that is not the options or the match. */
interface Table {
  readonly leader: Seat | null;
  readonly players: PerSeat<Player | null>;
  readonly ready: readonly Seat[];
}

export interface SavedRoom extends Table {
  readonly format: typeof SAVED_FORMAT;
  readonly code: string;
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
  const { code, options, leader, players, ready } = rec;
  return { format: SAVED_FORMAT, code, options, leader, players, ready, match: rec.match && saveMatch(rec.match) };
}

function loadPlayer(value: unknown): Player | null | string {
  if (value === null) return null;
  if (!isFields(value)) return "a player is not an object";
  const { name, token, covered } = value;
  if (typeof name !== "string" || name.length === 0 || name.length > NAME_MAX) return "a player's name is wrong";
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return "a player's token is wrong";
  if (typeof covered !== "boolean") return "a player's covered mark is wrong";
  return { name, token, covered };
}

function loadPlayers(value: unknown): PerSeat<Player | null> | string {
  if (!Array.isArray(value) || value.length !== TABLE.seats) return `players must be ${TABLE.seats} seats`;
  const loaded = value.map(loadPlayer);
  const problem = loaded.find((p) => typeof p === "string");
  if (problem !== undefined) return problem;
  return loaded.filter((p) => typeof p !== "string");
}

function loadSeats(value: unknown): readonly Seat[] | null {
  return Array.isArray(value) && value.every((seat) => isSeatAt(TABLE, seat)) ? value : null;
}

function loadTable(raw: Fields): Table | string {
  const players = loadPlayers(raw.players);
  if (typeof players === "string") return players;
  const leader = raw.leader === null ? null : isSeatAt(TABLE, raw.leader) ? raw.leader : undefined;
  if (leader === undefined || (leader !== null && players[leader] === null)) return "the leader is not a player";
  const ready = loadSeats(raw.ready);
  if (ready === null) return "the ready seats are wrong";
  return { leader, players, ready };
}

function loadMove(value: unknown): SavedMove | null {
  if (!isFields(value)) return null;
  if (isSeed(value.deal)) return { deal: value.deal };
  return isSeatAt(TABLE, value.seat) && value.action !== undefined ? { seat: value.seat, action: value.action } : null;
}

function loadMatch(value: unknown, options: Options): Match | null | string {
  if (value === null) return null;
  if (!isFields(value)) return "the match is not an object";
  const { seed, firstEvent, moves } = value;
  if (!isSeed(seed)) return "the match's seed is wrong";
  if (typeof firstEvent !== "number" || !Number.isSafeInteger(firstEvent) || firstEvent < 0) {
    return "the match's first event number is wrong";
  }
  if (!Array.isArray(moves)) return "the match's moves are not a list";
  const loaded = moves.map(loadMove);
  if (loaded.includes(null)) return "a move is not a seat's action or a deal";
  return replayMatch(
    options,
    seed,
    firstEvent,
    loaded.filter((m) => m !== null),
  );
}

/** A room from its saved JSON, or why it can't be loaded. */
export function fromSaved(raw: unknown): RoomRecord | string {
  if (!isFields(raw)) return "not an object";
  if (raw.format !== SAVED_FORMAT) return `saved in format ${String(raw.format)}, not ${SAVED_FORMAT}`;
  const { code } = raw;
  if (typeof code !== "string" || !JOIN_CODE_PATTERN.test(code)) return "the join code is wrong";
  const options = parseOptions(raw.options);
  if (typeof options === "string") return options;
  const table = loadTable(raw);
  if (typeof table === "string") return table;
  const match = loadMatch(raw.match, options);
  if (typeof match === "string") return match;
  return { code, options, ...table, match };
}
