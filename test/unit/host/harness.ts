// Test doubles for the room host: a clock that only moves when told, randomness that counts, and clients that record
// what the host sends them and can play their seat with the bot.

import assert from "node:assert/strict";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import type { Seat } from "../../../src/engine/seats.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { Options } from "../../../src/engine/t42/options.ts";
import type { SeatView } from "../../../src/engine/games.ts";
import type { RoomInfo, ServerMessage } from "../../../src/protocol/messages.ts";
import { JOIN_CODE_LETTERS } from "../../../src/protocol/parse.ts";
import type { Pacing } from "../../../src/host/pacing.ts";
import type { Connection } from "../../../src/host/room.ts";
import type { Session } from "../../../src/host/rooms.ts";
import { Rooms } from "../../../src/host/rooms.ts";
import type { RoomRecord } from "../../../src/host/room-record.ts";
import { fromSaved, toSaved } from "../../../src/host/saved.ts";
import type { Cancel, Randomness, RoomStore, Thinker, Timers } from "../../../src/host/sources.ts";
import { inlineThinker } from "../../../src/host/sources.ts";
import { startMatch, viewOf } from "../../../src/host/match.ts";
import { Inbox } from "../inbox.ts";

/** The view of the seat to move first in a fresh game. */
export function firstView(): SeatView {
  const { match } = startMatch({ game: "t42", options: DEFAULT_OPTIONS, seed: [1, 2, 3, 4], firstEvent: 0 });
  return viewOf(match, viewOf(match, 0).turn);
}

interface Timer {
  readonly at: number;
  readonly order: number;
  readonly run: () => void;
}

export class FakeClock implements Timers {
  #now: number;
  #timers: Timer[] = [];
  #order = 0;

  /** A clock reading `start`: a later start is a host started again after some time. */
  constructor(start = 0) {
    this.#now = start;
  }

  after(ms: number, run: () => void): Cancel {
    const timer = { at: this.#now + ms, order: this.#order++, run };
    this.#timers.push(timer);
    return () => {
      this.#timers = this.#timers.filter((t) => t !== timer);
    };
  }

  now(): number {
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
export const PACING: Pacing = { botMs: 500, afterTrickMs: 1500, graceMs: 20_000, idleMs: 600_000 };

/** A store that keeps each room's latest record in memory, as a disk store keeps its file. */
export class MemoryStore implements RoomStore {
  readonly records = new Map<string, RoomRecord>();

  save(record: RoomRecord): void {
    this.records.set(record.code, record);
  }

  remove(code: string): void {
    this.records.delete(code);
  }
}

/** A client of the host: what it sent and received, and its seat as the host last told it. */
export class Client extends Inbox implements Connection {
  #closed = false;
  readonly #session: Session;

  constructor(rooms: Rooms) {
    super();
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

  /** Takes its turn with the bot, or says it is ready for the next hand; false if it had nothing to do. */
  takeTurn(): boolean {
    if (this.all("update").length === 0) return false;
    const v = this.view;
    if (v.phase === "handOver" && !this.#readyFor()) {
      this.#readyAt = this.last("update").n;
      this.say({ t: "ready" });
      return true;
    }
    const action = chooseAction(v);
    if (action === null) return false;
    this.say({ t: "act", action });
    return true;
  }

  /** The update this client said it was ready after: hand numbers start again with every game, update numbers don't. */
  #readyAt = -1;

  #readyFor(): boolean {
    return this.#readyAt === this.last("update").n;
  }
}

export interface Table {
  readonly clock: FakeClock;
  readonly random: CountingRandomness;
  readonly store: MemoryStore;
  readonly rooms: Rooms;
  /** Every line the host logged. */
  readonly logs: string[];
}

/**
 * A host with fresh doubles; pass `store` to start it from the rooms an earlier host saved, as after a restart, and
 * `startAt` for the time it starts at, and `thinker` for where its bots think (at once, on the test's thread, by default).
 */
export function table(store = new MemoryStore(), startAt = 0, thinker: Thinker = inlineThinker): Table {
  const clock = new FakeClock(startAt);
  const random = new CountingRandomness();
  const logs: string[] = [];
  const log = (line: string): void => void logs.push(line);
  const rooms = new Rooms({ timers: clock, random, pacing: PACING, store, log, thinker });
  rooms.restore([...store.records.values()]);
  return { clock, random, store, rooms, logs };
}

type Json = Record<string, unknown>;

/** The room's saved form as the JSON a disk store would write and read back. */
export function onDisk(t: Table, code: string): Json {
  const rec = t.store.records.get(code);
  if (rec === undefined) throw new Error(`the store has no room ${code}`);
  return JSON.parse(JSON.stringify(toSaved(rec))) as Json;
}

/**
 * A new host started from what `t` saved, each room read back from JSON as after a restart, `downMs` after `t`'s
 * clock reads now (the time the server was down).
 */
export function restarted(t: Table, downMs = 0): Table {
  const store = new MemoryStore();
  for (const code of t.store.records.keys()) {
    const loaded = fromSaved(onDisk(t, code));
    if (typeof loaded === "string") throw new Error(`room ${code} did not load: ${loaded}`);
    store.save(loaded);
  }
  return table(store, t.clock.now() + downMs);
}

/** Takes `n` steps of play: a client's turn when one can move, else the next timer. */
export function playSome(t: Table, clients: readonly Client[], n: number): void {
  for (let i = 0; i < n; i++) if (!clients.some((c) => c.takeTurn())) t.clock.step();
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
