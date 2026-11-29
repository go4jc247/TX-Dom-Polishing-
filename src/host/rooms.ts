// Every open room, by join code, and one session per client connection. A session checks each message, sends
// create, join and resume to the registry, and everything else to the room it is in. The server runs one Rooms for
// all its WebSockets; single player runs one in the page with a local connection.

import type { Options } from "../engine/t42/options.ts";
import type { ClientMessage } from "../protocol/messages.ts";
import { parseClientMessage } from "../protocol/parse.ts";
import type { Connection, HostDeps } from "./room.ts";
import { refuse, Room } from "./room.ts";

/** What a transport calls for its connection: each message as parsed JSON, and when the connection closes. */
export interface Session {
  receive(raw: unknown): void;
  closed(): void;
}

type EntryMessage = Extract<ClientMessage, { t: "create" | "join" | "resume" }>;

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
        room?.dropped(conn);
        room = null;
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
    room.receive(conn, message);
    return message.t === "leave" ? null : room;
  }

  #enter(conn: Connection, message: EntryMessage): Room | null {
    if (message.t === "create") {
      const room = this.#open(message.options);
      return room.join(conn, message.name) ? room : null;
    }
    const room = this.#rooms.get(message.code);
    if (room === undefined) {
      refuse(conn, "noRoom", "no room has that code");
      return null;
    }
    const entered =
      message.t === "join" ? room.join(conn, message.name) : room.resume(conn, message.token, message.after);
    return entered ? room : null;
  }

  #open(options: Options): Room {
    let code = this.#deps.random.code();
    while (this.#rooms.has(code)) code = this.#deps.random.code();
    const room = new Room(code, options, this.#deps, () => {
      if (this.#rooms.get(code) === room) this.#rooms.delete(code);
    });
    this.#rooms.set(code, room);
    return room;
  }
}
