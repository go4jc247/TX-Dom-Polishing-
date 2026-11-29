// The single-player transport: a room host (src/host Rooms) running in the page. It behaves like a WebSocket so the
// rest of the client can't tell the difference: every message is copied through JSON, both ways, and delivered on a
// later tick in the order sent, so the host is never re-entered from inside one of its own calls; a connection the
// host closes goes down and a new one opens.

import type { Connection } from "../../host/room.ts";
import type { Rooms, Session } from "../../host/rooms.ts";
import type { ClientMessage, ServerMessage } from "../../protocol/messages.ts";
import type { Transport, TransportEvents } from "./transport.ts";

/** Runs `run` soon, after the current call returns; calls run in the order they were deferred. */
export type Defer = (run: () => void) => void;

/** The part of the room host this transport uses: it takes new connections. */
export type Host = Pick<Rooms, "connect">;

/** One connection to the in-page host. */
interface Link {
  readonly session: Session;
  /** The client heard it open; only then does it hear it go down, as with a WebSocket. */
  opened: boolean;
  /** The client let go of it: nothing more reaches the client from it. */
  closed: boolean;
  /** The host heard it close, after every message the client sent before closing it. */
  ended: boolean;
}

function copy<T>(message: T): T {
  return JSON.parse(JSON.stringify(message)) as T;
}

export class LocalTransport implements Transport {
  readonly #rooms: Host;
  readonly #defer: Defer;
  #events: TransportEvents | null = null;
  #link: Link | null = null;
  #stopped = false;

  // queueMicrotask is wrapped: browsers throw "Illegal invocation" when it is called as a method of this object.
  constructor(rooms: Host, defer: Defer = (run) => queueMicrotask(run)) {
    this.#rooms = rooms;
    this.#defer = defer;
  }

  start(events: TransportEvents): void {
    this.#events = events;
    this.#connect();
  }

  send(message: ClientMessage): void {
    const link = this.#link;
    if (link === null) return;
    const sent = copy(message);
    this.#defer(() => {
      if (!link.ended) link.session.receive(sent);
    });
  }

  reconnect(): void {
    if (this.#stopped || this.#events === null) return;
    this.#close(this.#link);
    // A down listener may have made the new connection already.
    if (!this.#stopped && this.#link === null) this.#connect();
  }

  stop(): void {
    this.#stopped = true;
    this.#close(this.#link);
  }

  #connect(): void {
    // The session is made below, after the connection that refers to it; `link` is set before any call can reach it.
    let link: Link | null = null;
    const conn: Connection = {
      send: (message) => this.#deliver(link, copy(message)),
      close: () => this.#defer(() => this.#hostClosed(link)),
    };
    link = { session: this.#rooms.connect(conn), opened: false, closed: false, ended: false };
    this.#link = link;
    const made = link;
    this.#defer(() => {
      if (this.#link !== made) return;
      made.opened = true;
      this.#events?.open();
    });
  }

  #deliver(link: Link | null, message: ServerMessage): void {
    this.#defer(() => {
      if (link !== null && this.#link === link) this.#events?.message(message);
    });
  }

  /**
   * The host closed the connection: it goes down, and a new one opens, as the online transport would, unless whoever
   * heard it went down already made a new one (or stopped).
   */
  #hostClosed(link: Link | null): void {
    if (link === null || this.#link !== link) return;
    this.#close(link);
    if (!this.#stopped && this.#link === null) this.#connect();
  }

  /**
   * Ends `link`: the client hears it went down now if it heard it open, and the host hears it closed once the messages
   * already sent on it have reached it (deferred calls run in order), as a closing WebSocket sends what it holds first.
   */
  #close(link: Link | null): void {
    if (link === null || link.closed) return;
    link.closed = true;
    if (this.#link === link) this.#link = null;
    this.#defer(() => {
      link.ended = true;
      link.session.closed();
    });
    if (link.opened) this.#events?.down();
  }
}
