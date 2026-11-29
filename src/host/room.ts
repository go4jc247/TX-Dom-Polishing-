// One room's live side: the connections to its seats, the timers for bots and dropped players, and the messages out.
// The room's data lives in a RoomRecord and its game in a Match; this class decides when they change and who hears.
// Every player gets only their own seat's view. Bots move on a timer, and the room waits while nobody is connected.

import { chooseAction } from "../engine/ai/bot.ts";
import type { Seat } from "../engine/seats.ts";
import type { Options } from "../engine/t42/options.ts";
import { view } from "../engine/t42/view.ts";
import type { ClientMessage, Reason, ServerMessage } from "../protocol/messages.ts";
import type { LoggedEvent, Match, Step } from "./match.ts";
import { dealNext, eventsAfter, playMove, startMatch } from "./match.ts";
import type { Pacing } from "./pacing.ts";
import type { RoomRecord } from "./room-record.ts";
import {
  botPlays,
  hasPlayers,
  movePlayer,
  newRoom,
  openSeat,
  phaseOf,
  readyToDeal,
  roomInfo,
  seatOfToken,
  withConnectedLeader,
  withoutCovered,
  withPlayer,
} from "./room-record.ts";
import type { Cancel, Randomness, Timers } from "./sources.ts";

/**
 * One client's link, whatever carries it (a WebSocket, or a function call in single player).
 * `send` and `close` must hand off and return: neither may call back into the room before returning, since the room
 * is mid-update while it calls them. A local transport delivers on a later tick.
 */
export interface Connection {
  send(message: ServerMessage): void;
  close(): void;
}

export interface HostDeps {
  readonly timers: Timers;
  readonly random: Randomness;
  readonly pacing: Pacing;
}

/** The messages a client sends once it has a seat. */
export type RoomMessage = Exclude<ClientMessage, { t: "create" | "join" | "resume" }>;

export function refuse(conn: Connection, reason: Reason, message: string): void {
  conn.send({ t: "error", reason, message });
}

function sendUpdate(conn: Connection, seat: Seat, match: Match, events: readonly LoggedEvent[]): void {
  const n = events[0]?.n ?? match.nextEvent;
  conn.send({ t: "update", n, events: events.map((e) => e.event), view: view(match.game, seat) });
}

function seatOf(connections: ReadonlyMap<Seat, Connection>, conn: Connection): Seat | null {
  for (const [seat, c] of connections) if (c === conn) return seat;
  return null;
}

export class Room {
  #rec: RoomRecord;
  readonly #deps: HostDeps;
  /** Called once, when the last player has gone. */
  readonly #emptied: () => void;
  readonly #connections = new Map<Seat, Connection>();
  /** Dropped players still inside their grace period. */
  readonly #grace = new Map<Seat, Cancel>();
  /** The next bot move. */
  #pending: Cancel | null = null;

  constructor(code: string, options: Options, deps: HostDeps, emptied: () => void) {
    this.#rec = newRoom(code, options);
    this.#deps = deps;
    this.#emptied = emptied;
  }

  /** A new player takes the first open seat. False if the room refused them (it told them why). */
  join(conn: Connection, name: string): boolean {
    if (phaseOf(this.#rec) === "playing") {
      refuse(conn, "inProgress", "a game is on in this room: join when it ends");
      return false;
    }
    const seat = openSeat(this.#rec);
    if (seat === null) {
      refuse(conn, "roomFull", "all four seats are taken");
      return false;
    }
    const token = this.#deps.random.token();
    this.#rec = withPlayer(this.#rec, seat, { name, token, covered: false });
    this.#connections.set(seat, conn);
    conn.send({ t: "joined", code: this.#rec.code, token, seat });
    this.#refreshRoom();
    return true;
  }

  /** A player comes back with their token and gets the events after `after`. False if the token is not here. */
  resume(conn: Connection, token: string, after: number): boolean {
    const seat = seatOfToken(this.#rec, token);
    const player = seat === null ? null : this.#rec.players[seat];
    if (seat === null || player === null) {
      refuse(conn, "badToken", "that seat token is not in this room");
      return false;
    }
    const old = this.#connections.get(seat);
    this.#connections.set(seat, conn);
    if (old !== undefined && old !== conn) {
      refuse(old, "replaced", "this seat was taken back on another connection");
      old.close();
    }
    this.#grace.get(seat)?.();
    this.#grace.delete(seat);
    if (player.covered) this.#rec = withPlayer(this.#rec, seat, { ...player, covered: false });
    conn.send({ t: "joined", code: this.#rec.code, token, seat });
    this.#refreshRoom();
    const match = this.#rec.match;
    if (match !== null) sendUpdate(conn, seat, match, eventsAfter(match, after));
    this.#schedule();
    return true;
  }

  receive(conn: Connection, message: RoomMessage): void {
    const seat = seatOf(this.#connections, conn);
    if (seat === null) {
      refuse(conn, "notInRoom", "this connection has no seat here");
      return;
    }
    switch (message.t) {
      case "sit":
        return this.#sit(conn, seat, message.seat);
      case "start":
        return this.#start(conn, seat);
      case "act":
        return this.#act(conn, seat, message.action);
      case "ready":
        return this.#ready(conn, seat);
      case "chat":
        return this.#chat(seat, message.text);
      case "leave":
        return this.#leave(seat);
    }
  }

  /** The connection is gone (not a leave): the player keeps the seat and has a grace period to come back. */
  dropped(conn: Connection): void {
    const seat = seatOf(this.#connections, conn);
    if (seat === null) return;
    this.#connections.delete(seat);
    this.#grace.set(
      seat,
      this.#deps.timers.after(this.#deps.pacing.graceMs, () => this.#graceOver(seat)),
    );
    this.#refreshRoom();
    this.#schedule();
  }

  #sit(conn: Connection, from: Seat, to: Seat): void {
    if (from === to) return;
    if (phaseOf(this.#rec) === "playing") return refuse(conn, "inProgress", "seats can't change during a game");
    if (this.#rec.players[to] !== null) return refuse(conn, "seatTaken", "someone sits there");
    this.#rec = movePlayer(this.#rec, from, to);
    this.#connections.delete(from);
    this.#connections.set(to, conn);
    const token = this.#rec.players[to]?.token ?? "";
    conn.send({ t: "joined", code: this.#rec.code, token, seat: to });
    this.#refreshRoom();
  }

  #start(conn: Connection, seat: Seat): void {
    if (this.#rec.leader !== seat) return refuse(conn, "notLeader", "only the room's leader can start a game");
    if (phaseOf(this.#rec) === "playing") return refuse(conn, "inProgress", "a game is already on");
    const firstEvent = this.#rec.match?.nextEvent ?? 0;
    this.#rec = { ...this.#rec, ready: [] };
    this.#commit(startMatch(this.#rec.options, this.#deps.random.seed(), firstEvent));
  }

  #act(conn: Connection, seat: Seat, action: unknown): void {
    const match = this.#rec.match;
    if (match === null || phaseOf(this.#rec) !== "playing") return refuse(conn, "notPlaying", "no game is on");
    const result = playMove(match, seat, action);
    if ("ok" in result) return refuse(conn, result.code, result.message);
    this.#commit(result);
  }

  #ready(conn: Connection, seat: Seat): void {
    if (this.#rec.match?.game.phase !== "handOver") return refuse(conn, "wrongPhase", "no hand is waiting to be dealt");
    if (!this.#rec.ready.includes(seat)) this.#rec = { ...this.#rec, ready: [...this.#rec.ready, seat] };
    this.#schedule();
  }

  #chat(seat: Seat, text: string): void {
    const name = this.#rec.players[seat]?.name ?? "";
    for (const conn of this.#connections.values()) conn.send({ t: "chat", seat, name, text });
  }

  #leave(seat: Seat): void {
    this.#connections.delete(seat);
    this.#rec = withPlayer(this.#rec, seat, null);
    this.#settle();
    this.#schedule();
  }

  /** Takes a step of the game: every connected player gets its events and their new view. */
  #commit(step: Step): void {
    const before = phaseOf(this.#rec);
    this.#rec = { ...this.#rec, match: step.match };
    for (const [seat, conn] of this.#connections) sendUpdate(conn, seat, step.match, step.events);
    const after = phaseOf(this.#rec);
    if (after !== before) {
      if (after === "over") this.#rec = withoutCovered(this.#rec);
      this.#settle();
    }
    this.#schedule();
  }

  /** Works out what happens next without a player: a deal, a bot's move after a pause, or nothing. */
  #schedule(): void {
    this.#pending?.();
    this.#pending = null;
    const match = this.#rec.match;
    if (match === null || phaseOf(this.#rec) !== "playing" || this.#connections.size === 0) return;
    if (match.game.phase === "handOver") {
      if (readyToDeal(this.#rec, new Set(this.#connections.keys()))) this.#deal(match);
      return;
    }
    if (!botPlays(this.#rec, match.game.turn)) return;
    const { botMs, afterTrickMs } = this.#deps.pacing;
    const ms = match.log.at(-1)?.event.type === "trickWon" ? afterTrickMs : botMs;
    this.#pending = this.#deps.timers.after(ms, () => this.#botMove());
  }

  #deal(match: Match): void {
    this.#rec = { ...this.#rec, ready: [] };
    this.#commit(dealNext(match, this.#deps.random.seed()));
  }

  #botMove(): void {
    this.#pending = null;
    const match = this.#rec.match;
    if (match === null) throw new Error("a bot move was timed with no game");
    const seat = match.game.turn;
    if (!botPlays(this.#rec, seat)) return this.#schedule();
    const action = chooseAction(view(match.game, seat));
    if (action === null) throw new Error(`the bot in seat ${seat} found no move`);
    const result = playMove(match, seat, action);
    if ("ok" in result) throw new Error(`the bot in seat ${seat} made a refused move: ${result.message}`);
    this.#commit(result);
  }

  /** A dropped player didn't come back in time: a bot covers them in a game, and outside one their seat opens. */
  #graceOver(seat: Seat): void {
    this.#grace.delete(seat);
    const player = this.#rec.players[seat];
    if (player === null || this.#connections.has(seat)) return;
    const covering = phaseOf(this.#rec) === "playing";
    this.#rec = withPlayer(this.#rec, seat, covering ? { ...player, covered: true } : null);
    this.#settle();
    this.#schedule();
  }

  /** Tells everyone the room's state, first handing the lead to someone connected if the leader is away. */
  #refreshRoom(): void {
    const connected = new Set(this.#connections.keys());
    this.#rec = withConnectedLeader(this.#rec, connected);
    const info = roomInfo(this.#rec, connected);
    for (const conn of this.#connections.values()) conn.send({ t: "room", room: info });
  }

  /** After seats change: tells everyone, or closes the room if nobody is left. */
  #settle(): void {
    if (hasPlayers(this.#rec)) return this.#refreshRoom();
    this.#pending?.();
    this.#pending = null;
    for (const cancel of this.#grace.values()) cancel();
    this.#grace.clear();
    this.#emptied();
  }
}
