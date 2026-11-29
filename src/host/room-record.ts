// A room as plain data: who sits where, who leads, the current or last game, and who is ready for the next hand. Every
// change makes a new record, so the room can save it whole. A seat is a player's identity in the room; the token in it
// proves who they are when they come back.

import type { PerSeat, Seat } from "../engine/seats.ts";
import { SEATS } from "../engine/seats.ts";
import type { Options } from "../engine/t42/options.ts";
import type { RoomInfo, RoomPhase, SeatInfo } from "../protocol/messages.ts";
import type { Match } from "./match.ts";

export interface Player {
  readonly name: string;
  readonly token: string;
  /** The player dropped and the grace period ran out: a bot plays the seat until they come back. */
  readonly covered: boolean;
}

export interface RoomRecord {
  readonly code: string;
  readonly options: Options;
  /** Who may start a game: passes to the lowest seat with a player when the leader goes, or to a connected one. */
  readonly leader: Seat | null;
  readonly players: PerSeat<Player | null>;
  /** The game being played, or the last one; null before the first. */
  readonly match: Match | null;
  /** Seats done looking at the last hand's result. */
  readonly ready: readonly Seat[];
}

export function newRoom(code: string, options: Options): RoomRecord {
  return { code, options, leader: null, players: [null, null, null, null], match: null, ready: [] };
}

export function phaseOf(rec: RoomRecord): RoomPhase {
  if (rec.match === null) return "lobby";
  return rec.match.game.phase === "gameOver" ? "over" : "playing";
}

export function openSeat(rec: RoomRecord): Seat | null {
  return SEATS.find((seat) => rec.players[seat] === null) ?? null;
}

export function seatOfToken(rec: RoomRecord, token: string): Seat | null {
  return SEATS.find((seat) => rec.players[seat]?.token === token) ?? null;
}

export function hasPlayers(rec: RoomRecord): boolean {
  return SEATS.some((seat) => rec.players[seat] !== null);
}

function replaced<T>(items: PerSeat<T>, seat: Seat, value: T): PerSeat<T> {
  const copy: PerSeat<T> = [items[0], items[1], items[2], items[3]];
  copy[seat] = value;
  return copy;
}

function withLeader(rec: RoomRecord): RoomRecord {
  if (rec.leader !== null && rec.players[rec.leader] !== null) return rec;
  return { ...rec, leader: SEATS.find((seat) => rec.players[seat] !== null) ?? null };
}

/** Puts `player` in `seat`, or empties it; the leader passes on if they left. */
export function withPlayer(rec: RoomRecord, seat: Seat, player: Player | null): RoomRecord {
  const ready = rec.ready.filter((s) => s !== seat);
  return withLeader({ ...rec, players: replaced(rec.players, seat, player), ready });
}

/** Opens the seats of covered players: they were gone for the rest of a game that has ended. */
export function withoutCovered(rec: RoomRecord): RoomRecord {
  return SEATS.reduce((r, seat) => (r.players[seat]?.covered === true ? withPlayer(r, seat, null) : r), rec);
}

/** Moves the player in `from` to the empty seat `to`; a leader stays leader. */
export function movePlayer(rec: RoomRecord, from: Seat, to: Seat): RoomRecord {
  const players = replaced(replaced(rec.players, to, rec.players[from] ?? null), from, null);
  return { ...rec, players, leader: rec.leader === from ? to : rec.leader };
}

/** Hands the lead to the lowest connected seat when the leader is not connected; kept if nobody is. */
export function withConnectedLeader(rec: RoomRecord, connected: ReadonlySet<Seat>): RoomRecord {
  if (rec.leader !== null && connected.has(rec.leader)) return rec;
  const seat = SEATS.find((s) => connected.has(s) && rec.players[s] !== null);
  return seat === undefined ? rec : { ...rec, leader: seat };
}

/** A bot moves for this seat: a game is on and nobody sits there, or its player is covered. */
export function botPlays(rec: RoomRecord, seat: Seat): boolean {
  const player = rec.players[seat];
  return phaseOf(rec) === "playing" && (player === null || player.covered);
}

/** The next hand may be dealt: every connected player has seen the last one's result. */
export function readyToDeal(rec: RoomRecord, connected: ReadonlySet<Seat>): boolean {
  return [...connected].every((seat) => rec.ready.includes(seat));
}

function seatInfo(rec: RoomRecord, seat: Seat, connected: ReadonlySet<Seat>): SeatInfo {
  const player = rec.players[seat];
  if (player === null) return botPlays(rec, seat) ? { kind: "bot" } : { kind: "empty" };
  return { kind: "human", name: player.name, connected: connected.has(seat), covered: player.covered };
}

export function roomInfo(rec: RoomRecord, connected: ReadonlySet<Seat>): RoomInfo {
  const info = (seat: Seat): SeatInfo => seatInfo(rec, seat, connected);
  return {
    code: rec.code,
    phase: phaseOf(rec),
    leader: rec.leader,
    options: rec.options,
    seats: [info(0), info(1), info(2), info(3)],
  };
}
