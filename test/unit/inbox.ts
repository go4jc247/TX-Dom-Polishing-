// What a test client has been sent by the host, in order, with ways to look things up in it. The host tests' clients
// (function calls) and the server tests' clients (WebSockets) both build on it.

import assert from "node:assert/strict";
import type { GameEvent } from "../../src/engine/t42/state.ts";
import type { ServerMessage } from "../../src/protocol/messages.ts";

export type Of<T extends ServerMessage["t"]> = Extract<ServerMessage, { t: T }>;

export class Inbox {
  readonly received: ServerMessage[] = [];

  all<T extends ServerMessage["t"]>(t: T): Of<T>[] {
    return this.received.filter((m): m is Of<T> => m.t === t);
  }

  last<T extends ServerMessage["t"]>(t: T): Of<T> {
    const found = this.all(t).at(-1);
    if (found === undefined) throw new assert.AssertionError({ message: `client never got a ${t} message` });
    return found;
  }

  /** Every event this client was sent, with its number, in the order received. */
  get events(): { readonly n: number; readonly event: GameEvent }[] {
    return this.all("update").flatMap((u) => u.events.map((event, i) => ({ n: u.n + i, event })));
  }

  /** The number of the last event this client has, or -1. */
  get lastEvent(): number {
    return this.events.at(-1)?.n ?? -1;
  }
}
