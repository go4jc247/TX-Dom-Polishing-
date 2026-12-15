// One room's live side: who hears what, when bots move, and what happens when players drop, come back or leave.
// The room's data lives in a RoomRecord and its game in a Match; this class decides when they change, saves each change
// to the store and tells the players. Who is connected, and the grace and idle timers, live in Presence. Every player
// gets only their own seat's view. Bots move on a timer, and the room waits while nobody is connected. A bot starts
// thinking when its turn starts, on the thinker's thread (R-043), and moves once both the pause and its answer are in.

import type { Seat } from "../engine/seats.ts";
import { isSeatAt } from "../engine/seats.ts";
import type { Action } from "../engine/games.ts";
import { GAMES } from "../engine/games.ts";
import type { ClientMessage, PlayerWho, Reason, ServerMessage } from "../protocol/messages.ts";
import type { LoggedEvent, Match, Step } from "./match.ts";
import { dealNext, eventsAfter, playMove, startMatch, viewOf } from "./match.ts";
import type { Pacing } from "./pacing.ts";
import { pauseBefore } from "./pacing.ts";
import { Presence } from "./presence.ts";
import type { Player, RoomRecord } from "./room-record.ts";
import {
  botAt,
  botPlays,
  hasPlayers,
  movePlayer,
  openSeat,
  phaseOf,
  playerAt,
  readyToDeal,
  roomInfo,
  seatOfToken,
  seatsOfRoom,
  withConnectedLeader,
  withEmptySince,
  withoutCovered,
  withBot,
  withPlayer,
} from "./room-record.ts";
import { afterGame, agreed, allAgreed, hasSeries, nextTarget, seriesWinner } from "./series.ts";
import type { Cancel, Log, Randomness, RoomStore, Thinker, Timers } from "./sources.ts";
import type { Why } from "../engine/ai/why.ts";
import { characterOf } from "../engine/ai/characters.ts";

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
  readonly store: RoomStore;
  /** Where a room that closed after an error says what went wrong. */
  readonly log: Log;
  /** Where the room's bots work out their moves. */
  readonly thinker: Thinker;
}

/** A bot's move being worked out: for which match and seat, its answer once in, and how to stop it. */
interface Thinking {
  readonly match: Match;
  readonly seat: Seat;
  answer: Action | null | undefined;
  why: Why | undefined;
  cancel: Cancel;
}

/** The messages a client sends once it has a seat. */
export type RoomMessage = Exclude<ClientMessage, { t: "create" | "join" | "resume" }>;

export function refuse(conn: Connection, reason: Reason, message: string): void {
  conn.send({ t: "error", reason, message });
}

function sendUpdate(conn: Connection, seat: Seat, match: Match, events: readonly LoggedEvent[]): void {
  const n = events[0]?.n ?? match.nextEvent;
  conn.send({ t: "update", n, events: events.map((e) => e.event), view: viewOf(match, seat) });
}

/**
 * The events a resuming seat is sent: none when it holds no game, else those after `after`. `unsureFrom` is set for a
 * seat's first resume after a restart: the first event number the room file did not have. A seat holding events from
 * there on may hold different ones, so it is sent events from before what it holds, and its client takes the view.
 */
function eventsForResume(match: Match, after: number | null, unsureFrom: number | null): readonly LoggedEvent[] {
  if (after === null) return [];
  const lost = unsureFrom !== null && after >= unsureFrom;
  return eventsAfter(match, lost ? unsureFrom - 1 : after);
}

export class Room {
  #rec: RoomRecord;
  readonly #deps: HostDeps;
  /** Called once, when the room closes: the last player has gone, or nobody came back for the idle time. */
  readonly #emptied: () => void;
  readonly #presence: Presence;
  /** The pause before the next bot move. */
  #pending: Cancel | null = null;
  /** Whether that pause is over. */
  #due = false;
  /** The bot move being worked out. */
  #thinking: Thinking | null = null;
  /**
   * Seats loaded with the room that haven't resumed since, and the first event number the record didn't hold. A file
   * written before a crash can be behind what players saw, and the events numbered from here may differ from theirs.
   */
  readonly #unsure = new Set<Seat>();
  readonly #loadedAt: number;

  /** A room from its record: a new one, or one loaded after a restart, whose players are all away until they resume. */
  constructor(rec: RoomRecord, deps: HostDeps, emptied: () => void) {
    this.#rec = rec;
    this.#deps = deps;
    this.#emptied = emptied;
    const emptySince = rec.emptySince ?? deps.timers.now();
    this.#update(rec.emptySince === emptySince ? rec : { ...rec, emptySince });
    const events = { graceOver: (seat: Seat) => this.#graceOver(seat), idle: () => this.close() };
    this.#presence = new Presence(deps.timers, deps.pacing, events, emptySince);
    this.#loadedAt = rec.match?.nextEvent ?? 0;
    for (const seat of seatsOfRoom(rec)) if (playerAt(rec, seat) !== null) this.#presence.away(seat);
    for (const seat of seatsOfRoom(rec)) if (playerAt(rec, seat) !== null) this.#unsure.add(seat);
  }

  /** A new player takes the first open seat. False if the room refused them (it told them why). */
  join(conn: Connection, name: string, who?: PlayerWho): boolean {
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
    this.#update(withPlayer(this.#rec, seat, { name, token, covered: false, ...(who === undefined ? {} : { who }) }));
    this.#presence.attach(seat, conn);
    conn.send({ t: "joined", code: this.#rec.code, token, seat });
    this.#refreshRoom();
    return true;
  }

  /**
   * A player comes back with their token and gets the events after `after` (none when `after` is null, as the client
   * holds no game to carry on). False if the token is not here.
   */
  resume(conn: Connection, token: string, after: number | null, who?: PlayerWho): boolean {
    const seat = seatOfToken(this.#rec, token);
    const player = seat === null ? null : playerAt(this.#rec, seat);
    if (seat === null || player === null) {
      refuse(conn, "badToken", "that seat token is not in this room");
      return false;
    }
    const old = this.#presence.connectionAt(seat);
    this.#presence.attach(seat, conn);
    if (old !== undefined && old !== conn) {
      refuse(old, "replaced", "this seat was taken back on another connection");
      old.close();
    }
    this.#welcomeBack(seat, player, who);
    conn.send({ t: "joined", code: this.#rec.code, token, seat });
    this.#refreshRoom();
    const unsureFrom = this.#unsure.delete(seat) ? this.#loadedAt : null;
    const match = this.#rec.match;
    if (match !== null) sendUpdate(conn, seat, match, eventsForResume(match, after, unsureFrom));
    this.#schedule();
    return true;
  }

  receive(conn: Connection, message: RoomMessage): void {
    const seat = this.#presence.seatOf(conn);
    if (seat === null) {
      refuse(conn, "notInRoom", "this connection has no seat here");
      return;
    }
    this.#handle(conn, seat, message);
  }

  #handle(conn: Connection, seat: Seat, message: RoomMessage): void {
    switch (message.t) {
      case "sit":
        return this.#sit(conn, seat, message.seat);
      case "start":
        return this.#start(conn, seat);
      case "botAs":
        return this.#botAs(conn, seat, message.seat, message.character);
      case "act":
        return this.#act(conn, seat, message.action);
      case "ready":
        return this.#ready(conn, seat);
      case "chat":
        return this.#chat(seat, message.text);
      case "leave":
        return this.#leave(seat);
      case "bestOf":
        return this.#bestOf(conn, seat);
      case "noBestOf":
        return this.#noBestOf(conn);
    }
  }

  /** The connection is gone (not a leave): the player keeps the seat and has a grace period to come back. */
  dropped(conn: Connection): void {
    const seat = this.#presence.seatOf(conn);
    if (seat === null) return;
    this.#presence.away(seat);
    this.#refreshRoom();
    this.#schedule();
  }

  #sit(conn: Connection, from: Seat, to: Seat): void {
    if (from === to) return;
    if (!isSeatAt(GAMES[this.#rec.game].seatRing, to))
      return refuse(conn, "badMessage", `this table has no seat ${to}`);
    if (phaseOf(this.#rec) === "playing") return refuse(conn, "inProgress", "seats can't change during a game");
    if (playerAt(this.#rec, to) !== null) return refuse(conn, "seatTaken", "someone sits there");
    const token = playerAt(this.#rec, from)?.token ?? "";
    this.#update(movePlayer(this.#rec, from, to));
    this.#presence.move(from, to, conn);
    conn.send({ t: "joined", code: this.#rec.code, token, seat: to });
    this.#refreshRoom();
  }

  /** The leader picks the character for an empty seat's bot (R-098), outside a game. */
  #botAs(conn: Connection, from: Seat, to: Seat, character: string): void {
    if (this.#rec.leader !== from) return refuse(conn, "notLeader", "only the room's leader picks the bots");
    if (!isSeatAt(GAMES[this.#rec.game].seatRing, to))
      return refuse(conn, "badMessage", `this table has no seat ${to}`);
    if (phaseOf(this.#rec) === "playing") return refuse(conn, "inProgress", "bots can't change during a game");
    if (playerAt(this.#rec, to) !== null) return refuse(conn, "seatTaken", "someone sits there");
    if (characterOf(character).id !== character) return refuse(conn, "badMessage", "no character has that id");
    this.#update(withBot(this.#rec, to, character));
    this.#refreshRoom();
  }

  #start(conn: Connection, seat: Seat): void {
    if (this.#rec.leader !== seat) return refuse(conn, "notLeader", "only the room's leader can start a game");
    if (phaseOf(this.#rec) === "playing") return refuse(conn, "inProgress", "a game is already on");
    const firstEvent = this.#rec.match?.nextEvent ?? 0;
    const series = seriesWinner(this.#rec.series) === null ? this.#rec.series : null;
    this.#update({ ...this.#rec, ready: [], series, offer: null });
    const { game, options } = this.#rec;
    this.#commit(startMatch({ game, options, seed: this.#deps.random.seed(), firstEvent }));
  }

  #act(conn: Connection, seat: Seat, action: unknown): void {
    const match = this.#rec.match;
    if (match === null || phaseOf(this.#rec) !== "playing") return refuse(conn, "notPlaying", "no game is on");
    const result = playMove(match, seat, action);
    if ("ok" in result) return refuse(conn, result.code, result.message);
    this.#commit(result);
  }

  /** The winner of the last game, when the room plays best-of matches (Texas Moon); null on a tie or with none. */
  #lastWinner(): Seat | null {
    const game = this.#rec.match?.game;
    if (!hasSeries(this.#rec.game) || game === undefined || !("winner" in game)) return null;
    return typeof game.winner === "number" ? game.winner : null;
  }

  /** Offers the next best-of match after a game, or agrees to the one on offer; it starts once everyone agrees. */
  #bestOf(conn: Connection, seat: Seat): void {
    if (!hasSeries(this.#rec.game) || phaseOf(this.#rec) !== "over")
      return refuse(conn, "wrongPhase", "a best-of match is offered after a Texas Moon game");
    const target = this.#rec.offer?.target ?? nextTarget(this.#rec.series);
    if (target === null) return refuse(conn, "wrongPhase", "a best-of match is being played");
    const agreedSoFar = this.#rec.offer?.agreed ?? [];
    const offer = { target, agreed: agreedSoFar.includes(seat) ? agreedSoFar : [...agreedSoFar, seat] };
    this.#update({ ...this.#rec, offer });
    this.#refreshRoom();
  }

  #noBestOf(conn: Connection): void {
    if (this.#rec.offer === null) return refuse(conn, "wrongPhase", "no best-of match is on offer");
    this.#update({ ...this.#rec, offer: null });
    this.#refreshRoom();
  }

  /** Starts the best-of on offer once every player at the table who is connected and not covered has agreed. */
  #settleOffer(connected: ReadonlySet<Seat>): void {
    const { offer } = this.#rec;
    const players = seatsOfRoom(this.#rec).filter((s) => connected.has(s) && playerAt(this.#rec, s)?.covered === false);
    if (offer === null || !allAgreed(offer, players)) return;
    const series = agreed(this.#rec.series, offer, seatsOfRoom(this.#rec).length, this.#lastWinner());
    this.#update({ ...this.#rec, series, offer: null });
  }

  #ready(conn: Connection, seat: Seat): void {
    if (this.#rec.match?.game.phase !== "handOver") return refuse(conn, "wrongPhase", "no hand is waiting to be dealt");
    if (!this.#rec.ready.includes(seat)) this.#update({ ...this.#rec, ready: [...this.#rec.ready, seat] });
    this.#schedule();
  }

  #chat(seat: Seat, text: string): void {
    const name = playerAt(this.#rec, seat)?.name ?? "";
    for (const [, conn] of this.#presence.entries()) conn.send({ t: "chat", seat, name, text });
  }

  #leave(seat: Seat): void {
    this.#presence.forget(seat);
    this.#update(withPlayer(this.#rec, seat, null));
    this.#settle();
    this.#schedule();
  }

  /** Takes a step of the game: every connected player gets its events and their new view. */
  #commit(step: Step): void {
    const before = phaseOf(this.#rec);
    this.#update({ ...this.#rec, match: step.match });
    for (const [seat, conn] of this.#presence.entries()) sendUpdate(conn, seat, step.match, step.events);
    const after = phaseOf(this.#rec);
    if (after !== before) {
      if (after === "over")
        this.#update({ ...withoutCovered(this.#rec), series: afterGame(this.#rec.series, this.#lastWinner()) });
      this.#settle();
    }
    this.#schedule();
  }

  /** Works out what happens next without a player: a deal, a bot's move after a pause, or nothing. */
  #schedule(): void {
    this.#pending?.();
    this.#pending = null;
    this.#due = false;
    const match = this.#rec.match;
    if (match === null || phaseOf(this.#rec) !== "playing" || this.#presence.count === 0) return this.#stopThinking();
    if (match.game.phase === "handOver") {
      this.#stopThinking();
      if (readyToDeal(this.#rec, this.#presence.connectedSeats())) this.#deal(match);
      return;
    }
    const seat = this.#botToMove(match);
    if (seat === null) return this.#stopThinking();
    this.#think(match, seat);
    const ms = pauseBefore(match, this.#deps.pacing);
    this.#pending = this.#deps.timers.after(ms, () => {
      this.#pending = null;
      this.#due = true;
      this.#botMove();
    });
  }

  /**
   * The bot seat to move next: one that may lay down out of turn (R-068; bots lay down whenever they may), else the
   * seat whose turn it is when a bot plays it, else none.
   */
  #botToMove(match: Match): Seat | null {
    const turn = match.game.turn;
    const laysDown = seatsOfRoom(this.#rec).find(
      (s) => s !== turn && botPlays(this.#rec, s) && viewOf(match, s).legal.some((a) => a.type === "layDown"),
    );
    if (laysDown !== undefined) return laysDown;
    return botPlays(this.#rec, turn) ? turn : null;
  }

  #deal(match: Match): void {
    this.#update({ ...this.#rec, ready: [] });
    this.#commit(dealNext(match, this.#deps.random.seed()));
  }

  /** Starts working out the move of the bot in `seat` of `match`, unless that is under way already. */
  #think(match: Match, seat: Seat): void {
    if (this.#thinking?.match === match && this.#thinking.seat === seat) return;
    this.#stopThinking();
    const thinking: Thinking = { match, seat, answer: undefined, why: undefined, cancel: () => {} };
    this.#thinking = thinking;
    const done = (action: Action | null, why?: Why): void => {
      if (this.#thinking !== thinking) return;
      thinking.answer = action;
      thinking.why = why;
      this.#botMove();
    };
    thinking.cancel = this.#deps.thinker.think(viewOf(match, seat), done, botAt(this.#rec, seat));
  }

  #stopThinking(): void {
    this.#thinking?.cancel();
    this.#thinking = null;
  }

  /** Plays the bot's move once both the pause is over and its answer is in. */
  #botMove(): void {
    const thinking = this.#thinking;
    if (!this.#due || thinking === null || thinking.answer === undefined) return;
    this.#due = false;
    this.#thinking = null;
    const { match, seat, answer, why } = thinking;
    if (this.#rec.match !== match || !botPlays(this.#rec, seat)) return this.#schedule();
    if (answer === null) throw new Error(`the bot in seat ${seat} found no move`);
    const result = playMove(match, seat, answer, { by: "bot", ...(why === undefined ? {} : { why }) });
    if ("ok" in result) throw new Error(`the bot in seat ${seat} made a refused move: ${result.message}`);
    this.#commit(result);
  }

  /** A player back in their seat: no longer covered by a bot, with who they now say they are. */
  #welcomeBack(seat: Seat, player: Player, who: PlayerWho | undefined): void {
    if (!player.covered && who === undefined) return;
    this.#update(withPlayer(this.#rec, seat, { ...player, ...(who === undefined ? {} : { who }), covered: false }));
  }

  /** A dropped player didn't come back in time: a bot covers them in a game, and outside one their seat opens. */
  #graceOver(seat: Seat): void {
    const player = playerAt(this.#rec, seat);
    if (player === null || this.#presence.connectionAt(seat) !== undefined) return;
    const covering = phaseOf(this.#rec) === "playing";
    this.#update(withPlayer(this.#rec, seat, covering ? { ...player, covered: true } : null));
    this.#settle();
    this.#schedule();
  }

  /**
   * Tells everyone the room's state, first handing the lead to someone connected if the leader is away, and noting
   * whether anyone is connected.
   */
  #refreshRoom(): void {
    const connected = this.#presence.connectedSeats();
    this.#update(withEmptySince(withConnectedLeader(this.#rec, connected), connected, this.#deps.timers.now()));
    this.#settleOffer(connected);
    const info = roomInfo(this.#rec, connected);
    for (const [, conn] of this.#presence.entries()) conn.send({ t: "room", room: info });
  }

  /** After seats change: tells everyone, or closes the room if nobody is left. */
  #settle(): void {
    if (hasPlayers(this.#rec)) return this.#refreshRoom();
    this.close();
  }

  /** Every change to the record goes through here, so the store always has the latest. */
  #update(rec: RoomRecord): void {
    if (rec === this.#rec) return;
    this.#rec = rec;
    this.#deps.store.save(rec);
  }

  /** Cancels the room's timers and forgets its connections; the record stays as saved (the server is stopping). */
  stop(): void {
    this.#pending?.();
    this.#pending = null;
    this.#due = false;
    this.#stopThinking();
    this.#presence.stop();
  }

  /**
   * Closes the room for good: anyone still connected is told and their connection closed, the timers stop, and the
   * store forgets the room. `problem` says what went wrong when an error closed it; it is logged. `entering` is a
   * connection that was coming in, which may not have a seat yet; it is told as well.
   */
  close(problem?: string, entering?: Connection): void {
    if (problem !== undefined) this.#deps.log(`room ${this.#rec.code} closed after an error: ${problem}`);
    const told = new Set<Connection>();
    for (const [, conn] of this.#presence.entries()) told.add(conn);
    if (entering !== undefined) told.add(entering);
    for (const conn of told) {
      refuse(conn, "roomClosed", "this room has closed");
      conn.close();
    }
    this.stop();
    this.#deps.store.remove(this.#rec.code);
    this.#emptied();
  }
}
