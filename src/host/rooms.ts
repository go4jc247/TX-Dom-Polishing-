// Every open room, by join code, and one session per client connection. A session checks each message, sends
// create, join and resume to the registry, and everything else to the room it is in. The server runs one Rooms for
// all its WebSockets; single player runs one in the page with a local connection.
//
// Every call into a room, from a message, one of its timers or a bot's answer, runs guarded. An error there is a bug:
// that room closes (its players are told, and its saved file goes, so a restart can't hit the same bug again) and every
// other room carries on.

import type { GameId, Options } from "../engine/games.ts";
import type { ClientMessage } from "../protocol/messages.ts";
import { parseClientMessage } from "../protocol/parse.ts";
import type { Connection, HostDeps } from "./room.ts";
import { refuse, Room } from "./room.ts";
import type { RoomRecord } from "./room-record.ts";
import { hasPlayers, newRoom } from "./room-record.ts";
import type { Thinker, Timers } from "./sources.ts";

/** What a transport calls for its connection: each message as parsed JSON, and when the connection closes. */
export interface Session {
  receive(raw: unknown): void;
  closed(): void;
}

type EntryMessage = Extract<ClientMessage, { t: "create" | "join" | "resume" }>;

function errorText(err: unknown): string {
  return err instanceof Error ? (err.stack ?? err.message) : String(err);
}

/**
 * Runs `run` in `room`; if it throws, closes the room and returns `otherwise`. `entering` is a connection that was
 * coming in when it threw: it may not have a seat yet, so it is told the room closed too.
 */
function guarded<T>(room: Room, run: () => T, otherwise: T, entering?: Connection): T {
  try {
    return run();
  } catch (err) {
    room.close(errorText(err), entering);
    return otherwise;
  }
}

function isEntry(message: ClientMessage): message is EntryMessage {
  return message.t === "create" || message.t === "join" || message.t === "resume";
}

export class Rooms {
  readonly #rooms = new Map<string, Room>();
  readonly #deps: HostDeps;

  constructor(deps: HostDeps) {
    this.#deps = deps;
  }

  /** How many rooms are open. */
  get size(): number {
    return this.#rooms.size;
  }

  connect(conn: Connection): Session {
    let room: Room | null = null;
    let open = true;
    return {
      receive: (raw) => {
        if (open) room = this.#receive(conn, room, raw);
      },
      closed: () => {
        open = false;
        const left = room;
        room = null;
        if (left !== null) guarded(left, () => left.dropped(conn), undefined);
      },
    };
  }

  /** Handles one message; returns the room the connection is in afterwards. */
  #receive(conn: Connection, room: Room | null, raw: unknown): Room | null {
    const message = parseClientMessage(raw);
    if (typeof message === "string") {
      refuse(conn, "badMessage", message);
      return room;
    }
    if (isEntry(message)) {
      if (room === null) return this.#enter(conn, message);
      refuse(conn, "alreadyInRoom", "leave this room first");
      return room;
    }
    if (room === null) {
      refuse(conn, "notInRoom", "create or join a room first");
      return null;
    }
    guarded(room, () => room.receive(conn, message), undefined);
    return message.t === "leave" ? null : room;
  }

  #enter(conn: Connection, message: EntryMessage): Room | null {
    if (message.t === "create") {
      const room = this.#open(message.game, message.options);
      return guarded(room, () => room.join(conn, message.name, message.who), false, conn) ? room : null;
    }
    const room = this.#rooms.get(message.code);
    if (room === undefined) {
      refuse(conn, "noRoom", "no room has that code");
      return null;
    }
    const enter = (): boolean =>
      message.t === "join"
        ? room.join(conn, message.name, message.who)
        : room.resume(conn, message.token, message.after, message.who);
    return guarded(room, enter, false, conn) ? room : null;
  }

  /**
   * Opens rooms saved before a restart, under their old codes; their players have the grace period to come back.
   * A room with nobody in it, or whose code is already open, is dropped from the store instead.
   */
  restore(records: readonly RoomRecord[]): void {
    for (const rec of records) {
      if (this.#rooms.has(rec.code)) continue;
      if (hasPlayers(rec)) this.#add(rec);
      else this.#deps.store.remove(rec.code);
    }
  }

  /** Cancels every room's timers, so nothing changes once the server has written its rooms out to shut down. */
  stop(): void {
    for (const room of this.#rooms.values()) room.stop();
  }

  #open(game: GameId, options: Options): Room {
    let code = this.#deps.random.code();
    while (this.#rooms.has(code)) code = this.#deps.random.code();
    return this.#add(newRoom(code, game, options));
  }

  #add(rec: RoomRecord): Room {
    const { code } = rec;
    const timers: Timers = {
      after: (ms, run) => this.#deps.timers.after(ms, () => guarded(room, run, undefined)),
      now: () => this.#deps.timers.now(),
    };
    const thinker: Thinker = {
      think: (view, done, character) =>
        this.#deps.thinker.think(view, (action, why) => guarded(room, () => done(action, why), undefined), character),
    };
    const room = new Room(rec, { ...this.#deps, timers, thinker }, () => {
      if (this.#rooms.get(code) === room) this.#rooms.delete(code);
    });
    this.#rooms.set(code, room);
    return room;
  }
}
