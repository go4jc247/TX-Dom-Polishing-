// The one interface between the client and a room host. Online it is a WebSocket to the server; in single player it
// is a room host running in the page. Either way messages go out as ClientMessage and come back as ServerMessage, each
// delivered on a later tick, never inside the call that caused it.

import type { ClientMessage, ServerMessage } from "../../protocol/messages.ts";

export interface TransportEvents {
  /** A connection is up: a new one, so the host knows nothing of this client until it creates, joins or resumes. */
  open(): void;
  message(message: ServerMessage): void;
  /** The connection went down. The transport tries again by itself and calls `open` when it is back. */
  down(): void;
}

export interface Transport {
  /** Starts connecting; `events` hears from it from then on. Called once. */
  start(events: TransportEvents): void;
  /** Sends on the open connection; dropped when there is none (the caller knows from `open` and `down`). */
  send(message: ClientMessage): void;
  /**
   * Drops the connection and makes a new one now. For a page coming back from the background, whose socket may be
   * dead without saying so, and to cut off whatever the old connection still had on its way. Messages already sent
   * still reach the host, as a closing WebSocket sends what it holds first.
   */
  reconnect(): void;
  /** Closes for good. */
  stop(): void;
}

/** Runs `run` after `ms` milliseconds unless the returned function is called first. */
export type Later = (ms: number, run: () => void) => () => void;

/** `Later` on the page's timers. */
export const timerLater: Later = (ms, run) => {
  const id = setTimeout(run, ms);
  return () => clearTimeout(id);
};
