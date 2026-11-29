// Test doubles for the room host: a clock that only moves when told, randomness that counts, and clients that record
// what the host sends them and can play their seat with the bot.

import assert from "node:assert/strict";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import type { Seat } from "../../../src/engine/seats.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { Options } from "../../../src/engine/t42/options.ts";
import type { GameEvent } from "../../../src/engine/t42/state.ts";
import type { SeatView } from "../../../src/engine/t42/view.ts";
import type { RoomInfo, ServerMessage } from "../../../src/protocol/messages.ts";
import { JOIN_CODE_LETTERS } from "../../../src/protocol/parse.ts";
import type { Pacing } from "../../../src/host/pacing.ts";
import type { Connection } from "../../../src/host/room.ts";
import type { Session } from "../../../src/host/rooms.ts";
import { Rooms } from "../../../src/host/rooms.ts";
import type { Cancel, Randomness, Timers } from "../../../src/host/sources.ts";

interface Timer {
  readonly at: number;
  readonly order: number;
  readonly run: () => void;
}

export class FakeClock implements Timers {
  #now = 0;
  #timers: Timer[] = [];
  #order = 0;

  after(ms: number, run: () => void): Cancel {
    const timer = { at: this.#now + ms, order: this.#order++, run };
    this.#timers.push(timer);
    return () => {
      this.#timers = this.#timers.filter((t) => t !== timer);
    };
  }

  get now(): number {
    return this.#now;
  }

  get pending(): number {
    return this.#timers.length;
  }

  /** Runs the earliest timer, moving the clock to it; false if none is set. */
  step(): boolean {
    const first = [...this.#timers].sort((a, b) => a.at - b.at || a.order - b.order)[0];
    if (first === undefined) return false;
    this.#timers = this.#timers.filter((t) => t !== first);
    this.#now = first.at;
    first.run();
    return true;
  }

  /** Moves the clock on `ms`, running every timer due on the way. */
  advance(ms: number): void {
    const end = this.#now + ms;
    while (this.#timers.some((t) => t.at <= end)) this.step();
    this.#now = end;
  }
}

/** Seeds, tokens and codes from a counter, so every run is the same. */
export class CountingRandomness implements Randomness {
  #n = 0;
  readonly codes: string[] = [];

  seed(): readonly [number, number, number, number] {
    this.#n += 1;
    return [this.#n, 7, 11, 13];
  }

  token(): string {
    this.#n += 1;
    return this.#n.toString(16).padStart(32, "0");
  }

  /** The next queued code if a test set one, else one made from the counter. */
  code(): string {
    const queued = this.codes.shift();
    if (queued !== undefined) return queued;
    this.#n += 1;
    let left = this.#n;
    let code = "";
    for (let i = 0; i < 5; i++) {
      code += JOIN_CODE_LETTERS.charAt(left % JOIN_CODE_LETTERS.length);
      left = Math.floor(left / JOIN_CODE_LETTERS.length);
    }
    return code;
  }
}

/** Test pacing, kept apart from the real one so tuning the game never changes what the tests check. */
export const PACING: Pacing = { botMs: 500, afterTrickMs: 1500, graceMs: 20_000 };

/** A client of the host: what it sent and received, and its seat as the host last told it. */
export class Client implements Connection {
  readonly received: ServerMessage[] = [];
  #closed = false;
  readonly #session: Session;

  constructor(rooms: Rooms) {
    this.#session = rooms.connect(this);
  }

  send(message: ServerMessage): void {
    this.received.push(message);
  }

  close(): void {
    this.#closed = true;
  }

  get closedByHost(): boolean {
    return this.#closed;
  }

  /** Sends a message (as the parsed JSON a transport would pass on). */
  say(message: unknown): void {
    this.#session.receive(message);
  }

  drop(): void {
    this.#session.closed();
  }

  all<T extends ServerMessage["t"]>(t: T): Extract<ServerMessage, { t: T }>[] {
    return this.received.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t);
  }

  last<T extends ServerMessage["t"]>(t: T): Extract<ServerMessage, { t: T }> {
    const found = this.all(t).at(-1);
    if (found === undefined) throw new assert.AssertionError({ message: `client never got a ${t} message` });
    return found;
  }

  get seat(): Seat {
    return this.last("joined").seat;
  }

  get token(): string {
    return this.last("joined").token;
  }

  get room(): RoomInfo {
    return this.last("room").room;
  }

  get view(): SeatView {
    return this.last("update").view;
  }

  /** Every event this client was sent, with its number, in the order received. */
  get events(): { readonly n: number; readonly event: GameEvent }[] {
    return this.all("update").flatMap((u) => u.events.map((event, i) => ({ n: u.n + i, event })));
  }

  /** The number of the last event this client has, or -1. */
  get lastEvent(): number {
    return this.events.at(-1)?.n ?? -1;
  }

  /** Takes its turn with the bot, or says it is ready for the next hand; false if it had nothing to do. */
  takeTurn(): boolean {
    if (this.all("update").length === 0) return false;
    const v = this.view;
    if (v.phase === "handOver" && !this.#readyFor(v)) {
      this.#readyHand = v.handNo;
      this.say({ t: "ready" });
      return true;
    }
    const action = chooseAction(v);
    if (action === null) return false;
    this.say({ t: "act", action });
    return true;
  }

  #readyHand = -1;

  #readyFor(v: SeatView): boolean {
    return this.#readyHand === v.handNo;
  }
}

export interface Table {
  readonly clock: FakeClock;
  readonly random: CountingRandomness;
  readonly rooms: Rooms;
}

export function table(): Table {
  const clock = new FakeClock();
  const random = new CountingRandomness();
  return { clock, random, rooms: new Rooms({ timers: clock, random, pacing: PACING }) };
}

/** A client that created a room, and so leads it from seat 0. */
export function host(t: Table, options: Options = DEFAULT_OPTIONS, name = "Ann"): Client {
  const client = new Client(t.rooms);
  client.say({ t: "create", name, options });
  return client;
}

export function joiner(t: Table, code: string, name: string): Client {
  const client = new Client(t.rooms);
  client.say({ t: "join", code, name });
  return client;
}

/**
 * Plays on until the room's game ends: connected clients take their turns as soon as they can, and the clock runs
 * the bots' timers when no client has anything to do. Fails if the game stalls.
 */
export function playToEnd(t: Table, clients: readonly Client[], watcher: Client = clients[0] ?? fail()): void {
  for (let i = 0; i < 20_000; i++) {
    if (watcher.room.phase === "over") return;
    if (clients.some((c) => c.takeTurn())) continue;
    assert.ok(t.clock.step(), "the game stalled: no client can move and no timer is set");
  }
  assert.fail("the game did not end");
}

function fail(): never {
  throw new Error("playToEnd needs a client");
}
