// Test doubles for the client: a transport the test opens, drops and feeds by hand, timers it runs by hand, a seat
// memory in a variable, and browser-style storage in a map that can be told to fail.

import type { ClientMessage, ServerMessage } from "../../../src/protocol/messages.ts";
import type { Later, Transport, TransportEvents } from "../../../src/client/net/transport.ts";
import type { KeyValue } from "../../../src/client/net/local-store.ts";
import type { SeatMemory } from "../../../src/client/state/client.ts";
import type { Seating } from "../../../src/client/state/state.ts";

export class FakeTransport implements Transport {
  readonly sent: ClientMessage[] = [];
  reconnects = 0;
  stopped = false;
  #events: TransportEvents | null = null;
  #open = false;

  start(events: TransportEvents): void {
    this.#events = events;
  }

  send(message: ClientMessage): void {
    this.sent.push(message);
  }

  /** Drops an open connection, as the real transports do; the test opens the new one. */
  reconnect(): void {
    this.reconnects += 1;
    if (this.#open) this.down();
  }

  stop(): void {
    this.stopped = true;
  }

  open(): void {
    this.#open = true;
    this.#on().open();
  }

  down(): void {
    this.#open = false;
    this.#on().down();
  }

  deliver(message: ServerMessage): void {
    this.#on().message(message);
  }

  #on(): TransportEvents {
    if (this.#events === null) throw new Error("the transport was never started");
    return this.#events;
  }
}

/**
 * A transport listener that writes down what it hears. With `reconnectOnDown` it makes a new connection whenever one
 * goes down, as a listener such as the client's wake may.
 */
export function listen(
  transport: Transport,
  reconnectOnDown = false,
): { readonly heard: string[]; readonly messages: ServerMessage[] } {
  const heard: string[] = [];
  const messages: ServerMessage[] = [];
  transport.start({
    open: () => void heard.push("open"),
    message: (m) => void messages.push(m),
    down: () => {
      heard.push("down");
      if (reconnectOnDown) transport.reconnect();
    },
  });
  return { heard, messages };
}

interface Timer {
  readonly ms: number;
  readonly run: () => void;
  cancelled: boolean;
}

/** Timers the test runs by hand. */
export class FakeTimers {
  readonly timers: Timer[] = [];

  readonly later: Later = (ms, run) => {
    const timer: Timer = { ms, run, cancelled: false };
    this.timers.push(timer);
    return () => {
      timer.cancelled = true;
    };
  };

  /** The pauses of the timers still waiting. */
  get waiting(): number[] {
    return this.timers.filter((t) => !t.cancelled).map((t) => t.ms);
  }

  /** Runs every timer still waiting. */
  runAll(): void {
    for (const timer of this.timers.splice(0)) if (!timer.cancelled) timer.run();
  }
}

export class FakeMemory implements SeatMemory {
  seating: Seating | null;
  saves = 0;

  constructor(seating: Seating | null = null) {
    this.seating = seating;
  }

  load(): Seating | null {
    return this.seating;
  }

  save(seating: Seating | null): void {
    this.saves += 1;
    this.seating = seating;
  }
}

export class MapStorage implements KeyValue {
  readonly map = new Map<string, string>();
  /** When set, every call throws, as a browser's storage does when it is full or turned off. */
  broken = false;

  getItem(key: string): string | null {
    this.#check();
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.#check();
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.#check();
    this.map.delete(key);
  }

  #check(): void {
    if (this.broken) throw new Error("storage is turned off");
  }
}
