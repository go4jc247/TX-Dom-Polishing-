// The online transport: one WebSocket to the server's /ws. When it drops it tries again after a pause that grows to a
// few seconds, and starts over at the shortest pause once a connection opens. The client resumes its seat on every
// new connection (see state/client.ts), so a drop costs nothing but the wait.

import type { ClientMessage, ServerMessage } from "../../protocol/messages.ts";
import type { Later, Transport, TransportEvents } from "./transport.ts";
import { timerLater } from "./transport.ts";

/** The parts of a browser WebSocket this transport uses. */
export interface SocketLike {
  onopen: ((ev: Event) => unknown) | null;
  onmessage: ((ev: MessageEvent) => unknown) | null;
  onclose: ((ev: CloseEvent) => unknown) | null;
  onerror: ((ev: Event) => unknown) | null;
  send(data: string): void;
  close(): void;
}

export interface SocketDeps {
  openSocket(url: string): SocketLike;
  readonly later: Later;
}

/** The pauses before each try after a drop, in milliseconds; the last one repeats. */
export const RETRY_MS: readonly number[] = [250, 500, 1_000, 2_000, 4_000];

const browserDeps: SocketDeps = { openSocket: (url) => new WebSocket(url), later: timerLater };

/** A server message from a frame's text, or null for anything that isn't a JSON object with a type. */
function decode(data: unknown): ServerMessage | null {
  if (typeof data !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(data);
    const isMessage =
      typeof parsed === "object" && parsed !== null && typeof (parsed as { t?: unknown }).t === "string";
    return isMessage ? (parsed as ServerMessage) : null;
  } catch {
    return null;
  }
}

export class SocketTransport implements Transport {
  readonly #url: string;
  readonly #deps: SocketDeps;
  #events: TransportEvents | null = null;
  #socket: SocketLike | null = null;
  #open = false;
  #retry: (() => void) | null = null;
  #failures = 0;
  #stopped = false;

  constructor(url: string, deps: SocketDeps = browserDeps) {
    this.#url = url;
    this.#deps = deps;
  }

  start(events: TransportEvents): void {
    this.#events = events;
    this.#connect();
  }

  send(message: ClientMessage): void {
    if (this.#open) this.#socket?.send(JSON.stringify(message));
  }

  reconnect(): void {
    if (this.#stopped || this.#events === null) return;
    this.#drop();
    this.#failures = 0;
    // A down listener may have made the new connection already.
    if (!this.#stopped && this.#socket === null) this.#connect();
  }

  stop(): void {
    this.#stopped = true;
    this.#drop();
  }

  #connect(): void {
    this.#cancelRetry();
    const socket = this.#deps.openSocket(this.#url);
    this.#socket = socket;
    socket.onopen = () => {
      if (this.#socket !== socket) return;
      this.#open = true;
      this.#failures = 0;
      this.#events?.open();
    };
    socket.onmessage = (ev) => {
      const message = this.#socket === socket ? decode(ev.data) : null;
      if (message !== null) this.#events?.message(message);
    };
    socket.onclose = () => this.#lost(socket);
    socket.onerror = () => this.#lost(socket);
  }

  /**
   * The socket closed or failed: says so if it was open, and tries again after a pause, unless whoever heard it went
   * down already made a new connection (or stopped).
   */
  #lost(socket: SocketLike): void {
    if (this.#socket !== socket) return;
    this.#drop();
    if (this.#stopped || this.#socket !== null) return;
    const ms = RETRY_MS[Math.min(this.#failures, RETRY_MS.length - 1)] ?? 0;
    this.#failures += 1;
    this.#retry = this.#deps.later(ms, () => {
      this.#retry = null;
      this.#connect();
    });
  }

  /** Lets go of the socket and any pending try; tells the client if a connection was open. */
  #drop(): void {
    this.#cancelRetry();
    const socket = this.#socket;
    const wasOpen = this.#open;
    this.#socket = null;
    this.#open = false;
    if (socket !== null) {
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
      socket.close();
    }
    if (wasOpen) this.#events?.down();
  }

  #cancelRetry(): void {
    this.#retry?.();
    this.#retry = null;
  }
}
