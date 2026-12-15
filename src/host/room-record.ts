// A room as plain data: who sits where, who leads, the current or last game, and who is ready for the next hand. Every
// change makes a new record, so the room can save it whole. A seat is a player's identity in the room; the token in it
// proves who they are when they come back.

import type { GameId, Options } from "../engine/games.ts";
import { GAMES } from "../engine/games.ts";
import type { PerSeat, Seat } from "../engine/seats.ts";
import { seatsOf } from "../engine/seats.ts";
import { DEFAULT_CHARACTER } from "../engine/ai/characters.ts";
import type { PlayerWho, RoomInfo, RoomPhase, SeatInfo } from "../protocol/messages.ts";
import type { Match } from "./match.ts";
import type { Series, SeriesOffer } from "./series.ts";

export interface Player {
  readonly name: string;
  readonly token: string;
  /** Who they are for the game logs: their hidden tag and device (messages.ts), when their client sent them. */
  readonly who?: PlayerWho;
  /** The player dropped and the grace period ran out: a bot plays the seat until they come back. */
  readonly covered: boolean;
}

export interface RoomRecord {
  readonly code: string;
  /** The game the room plays; its seat ring says how many seats the room has. */
  readonly game: GameId;
  readonly options: Options;
  /** Who may start a game: passes to the lowest seat with a player when the leader goes, or to a connected one. */
  readonly leader: Seat | null;
  readonly players: PerSeat<Player | null>;
  /** The game being played, or the last one; null before the first. */
  readonly match: Match | null;
  /** Seats done looking at the last hand's result. */
  readonly ready: readonly Seat[];
  /**
   * Since when nobody has been connected (milliseconds since 1970), or null while someone is. Saved with the room, so
   * its idle time runs from when its players left, not from the last restart.
   */
  readonly emptySince: number | null;
  /** Texas Moon's best-of match, and a best-of offered and not yet agreed (series.ts); null with none. */
  readonly series: Series | null;
  readonly offer: SeriesOffer | null;
  /**
   * The character the bot in each seat plays as (R-098), by id; missing in a room saved before characters, and null
   * for a seat never picked: The Professor, the full bot.
   */
  readonly bots?: PerSeat<string | null>;
}

/** The seats at the room's table. */
export function seatsOfRoom(rec: Pick<RoomRecord, "game">): readonly Seat[] {
  return seatsOf(GAMES[rec.game].seatRing);
}

export function newRoom(code: string, game: GameId, options: Options): RoomRecord {
  const players = seatsOfRoom({ game }).map(() => null);
  return {
    code,
    game,
    options,
    leader: null,
    players,
    match: null,
    ready: [],
    emptySince: null,
    series: null,
    offer: null,
  };
}

/** Notes since when nobody has been connected: kept while the room stays empty (from `now` if it just emptied). */
export function withEmptySince(rec: RoomRecord, connected: ReadonlySet<Seat>, now: number): RoomRecord {
  const emptySince = connected.size > 0 ? null : (rec.emptySince ?? now);
  return emptySince === rec.emptySince ? rec : { ...rec, emptySince };
}

export function phaseOf(rec: RoomRecord): RoomPhase {
  if (rec.match === null) return "lobby";
  return rec.match.game.phase === "gameOver" ? "over" : "playing";
}

/** Who sits in `seat`; nobody, for an empty seat. */
export function playerAt(rec: RoomRecord, seat: Seat): Player | null {
  return rec.players[seat] ?? null;
}

export function openSeat(rec: RoomRecord): Seat | null {
  return seatsOfRoom(rec).find((seat) => playerAt(rec, seat) === null) ?? null;
}

export function seatOfToken(rec: RoomRecord, token: string): Seat | null {
  return seatsOfRoom(rec).find((seat) => playerAt(rec, seat)?.token === token) ?? null;
}

export function hasPlayers(rec: RoomRecord): boolean {
  return seatsOfRoom(rec).some((seat) => playerAt(rec, seat) !== null);
}

function replaced<T>(items: PerSeat<T>, seat: Seat, value: T): PerSeat<T> {
  return items.map((item, at) => (at === seat ? value : item));
}

function withLeader(rec: RoomRecord): RoomRecord {
  if (rec.leader !== null && playerAt(rec, rec.leader) !== null) return rec;
  return { ...rec, leader: seatsOfRoom(rec).find((seat) => playerAt(rec, seat) !== null) ?? null };
}

/** Puts `player` in `seat`, or empties it; the leader passes on if they left. */
export function withPlayer(rec: RoomRecord, seat: Seat, player: Player | null): RoomRecord {
  const ready = rec.ready.filter((s) => s !== seat);
  return withLeader({ ...rec, players: replaced(rec.players, seat, player), ready });
}

/** Opens the seats of covered players: they were gone for the rest of a game that has ended. */
export function withoutCovered(rec: RoomRecord): RoomRecord {
  return seatsOfRoom(rec).reduce(
    (r, seat) => (playerAt(r, seat)?.covered === true ? withPlayer(r, seat, null) : r),
    rec,
  );
}

/** Moves the player in `from` to the empty seat `to`; a leader stays leader. */
export function movePlayer(rec: RoomRecord, from: Seat, to: Seat): RoomRecord {
  const players = replaced(replaced(rec.players, to, playerAt(rec, from)), from, null);
  return { ...rec, players, leader: rec.leader === from ? to : rec.leader };
}

/** Hands the lead to the lowest connected seat when the leader is not connected; kept if nobody is. */
export function withConnectedLeader(rec: RoomRecord, connected: ReadonlySet<Seat>): RoomRecord {
  if (rec.leader !== null && connected.has(rec.leader)) return rec;
  const seat = seatsOfRoom(rec).find((s) => connected.has(s) && playerAt(rec, s) !== null);
  return seat === undefined ? rec : { ...rec, leader: seat };
}

/** The character a bot plays as in `seat`: the one picked for it, The Professor for a player's seat or none picked. */
export function botAt(rec: RoomRecord, seat: Seat): string {
  return playerAt(rec, seat) === null ? (rec.bots?.[seat] ?? DEFAULT_CHARACTER) : DEFAULT_CHARACTER;
}

/** Sets the character the bot in `seat` plays as. */
export function withBot(rec: RoomRecord, seat: Seat, character: string): RoomRecord {
  const bots = seatsOfRoom(rec).map((s) => (s === seat ? character : (rec.bots?.[s] ?? null)));
  return { ...rec, bots };
}

/** A bot moves for this seat: a game is on and nobody sits there, or its player is covered. */
export function botPlays(rec: RoomRecord, seat: Seat): boolean {
  const player = playerAt(rec, seat);
  return phaseOf(rec) === "playing" && (player === null || player.covered);
}

/** The next hand may be dealt: every connected player has seen the last one's result. */
export function readyToDeal(rec: RoomRecord, connected: ReadonlySet<Seat>): boolean {
  return [...connected].every((seat) => rec.ready.includes(seat));
}

function seatInfo(rec: RoomRecord, seat: Seat, connected: ReadonlySet<Seat>): SeatInfo {
  const player = playerAt(rec, seat);
  // Only a picked character is sent: a seat never picked plays The Professor, as from a host before characters.
  const picked = rec.bots?.[seat] ?? null;
  const character = picked === null ? {} : { character: picked };
  if (player === null) return botPlays(rec, seat) ? { kind: "bot", ...character } : { kind: "empty", ...character };
  return { kind: "human", name: player.name, connected: connected.has(seat), covered: player.covered };
}

export function roomInfo(rec: RoomRecord, connected: ReadonlySet<Seat>): RoomInfo {
  const info = (seat: Seat): SeatInfo => seatInfo(rec, seat, connected);
  return {
    code: rec.code,
    game: rec.game,
    phase: phaseOf(rec),
    leader: rec.leader,
    options: rec.options,
    seats: seatsOfRoom(rec).map(info),
    series: rec.series,
    offer: rec.offer,
  };
}
