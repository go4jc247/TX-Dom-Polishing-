// A real server on a free port, with a temporary rooms folder and client folder, and WebSocket clients that record
// what they receive and can play their seat with the bot's bidding and the first legal tile. Pacing is fast, so a
// whole game takes a moment.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { WebSocket } from "ws";
import type { RawData } from "ws";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { ServerMessage } from "../../../src/protocol/messages.ts";
import { startApp } from "../../../src/server/app.ts";
import type { Limits, ServerConfig } from "../../../src/server/config.ts";
import { loadConfig } from "../../../src/server/config.ts";
import type { Of } from "../inbox.ts";
import { Inbox } from "../inbox.ts";

const WAIT_MS = 10_000;

/** Limits loose enough that bots playing a whole game at full speed never meet them. */
export const LOOSE: Limits = {
  entry: { burst: 1_000, refillMs: 1 },
  messages: { burst: 1_000, refillMs: 1 },
  chat: { burst: 1_000, refillMs: 1 },
};

export interface Live {
  readonly config: ServerConfig;
  readonly url: string;
  readonly logs: string[];
  /** Shuts down as the real server does: sockets cut, rooms stopped, changes written. */
  stop(): Promise<void>;
}

const cleanups = new WeakMap<TestContext, (() => unknown)[]>();

/**
 * Runs `undo` when the test ends, last in first out, so a server stops before the folders it writes to are removed
 * (node:test runs its own after hooks first in, first out).
 */
export function onEnd(t: TestContext, undo: () => unknown): void {
  const known = cleanups.get(t);
  if (known !== undefined) {
    known.push(undo);
    return;
  }
  const stack = [undo];
  cleanups.set(t, stack);
  t.after(async () => {
    for (let next = stack.pop(); next !== undefined; next = stack.pop()) await next();
  });
}

/** A folder that is removed when the test ends. */
export function folder(t: TestContext, prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  onEnd(t, () => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A client folder with a page, a hashed bundle and a hidden file, and a script beside the folder that must not show. */
export function distFolder(t: TestContext): string {
  const root = folder(t, "tx-dom-dist-");
  writeFileSync(join(root, "secret.js"), "outside");
  const dir = join(root, "dist");
  mkdirSync(dir);
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>42</title>");
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "assets", "main-AB23CD45.js"), "console.log(42);");
  writeFileSync(join(dir, ".env"), "SECRET=1");
  return dir;
}

export interface LiveOptions {
  readonly dataDir?: string;
  readonly limits?: Limits;
  readonly maxPayload?: number;
}

export async function live(t: TestContext, options: LiveOptions = {}): Promise<Live> {
  const base = loadConfig({ PORT: "0" }, tmpdir());
  const config: ServerConfig = {
    ...base,
    dataDir: options.dataDir ?? folder(t, "tx-dom-data-"),
    distDir: distFolder(t),
    pacing: { botMs: 2, afterTrickMs: 2, graceMs: 300, idleMs: 60_000 },
    limits: options.limits ?? LOOSE,
    maxPayload: options.maxPayload ?? base.maxPayload,
    saveDelayMs: 20,
  };
  const logs: string[] = [];
  const app = await startApp(config, (line) => void logs.push(line));
  onEnd(t, () => app.stop());
  return { config, url: `127.0.0.1:${app.port}`, logs, stop: () => app.stop() };
}

interface Waiter {
  readonly match: (m: ServerMessage) => boolean;
  readonly done: (m: ServerMessage) => void;
}

export class WsClient extends Inbox {
  readonly ws: WebSocket;
  /** Resolves with the close code once the socket has closed. */
  readonly closed: Promise<number>;
  #waiters: Waiter[] = [];
  #autoplay = false;
  #readyHand = -1;
  #actedAt = -1;

  private constructor(ws: WebSocket) {
    super();
    this.ws = ws;
    this.closed = new Promise((done) => ws.once("close", (code: number) => done(code)));
    ws.on("message", (data: RawData) => this.#receive(JSON.parse(String(data)) as ServerMessage));
  }

  static open(url: string, path = "/ws", headers: Readonly<Record<string, string>> = {}): Promise<WsClient> {
    const ws = new WebSocket(`ws://${url}${path}`, { headers });
    return new Promise((done, fail) => {
      ws.once("open", () => done(new WsClient(ws)));
      ws.once("error", fail);
    });
  }

  say(message: unknown): void {
    this.ws.send(JSON.stringify(message));
  }

  /** The first message (already received or still to come) of type `t` that passes `test`. */
  wait<T extends ServerMessage["t"]>(t: T, test: (m: Of<T>) => boolean = () => true): Promise<Of<T>> {
    const match = (m: ServerMessage): boolean => m.t === t && test(m as Of<T>);
    const found = this.received.find(match);
    if (found !== undefined) return Promise.resolve(found as Of<T>);
    return new Promise((done, fail) => {
      const timer = setTimeout(() => fail(new Error(`no ${t} message came in ${WAIT_MS} ms`)), WAIT_MS);
      this.#waiters.push({ match, done: (m) => (clearTimeout(timer), done(m as Of<T>)) });
    });
  }

  /** Plays the seat with the bot from now on, and says ready after each hand. */
  autoplay(): void {
    this.#autoplay = true;
    const last = this.all("update").at(-1);
    if (last !== undefined) this.#play(last);
  }

  /** Waits until the room's game has ended. */
  async gameOver(): Promise<void> {
    await this.wait("room", (m) => m.room.phase === "over");
  }

  #receive(message: ServerMessage): void {
    this.received.push(message);
    const ready = this.#waiters.filter((w) => w.match(message));
    this.#waiters = this.#waiters.filter((w) => !w.match(message));
    for (const waiter of ready) waiter.done(message);
    if (this.#autoplay && message.t === "update") this.#play(message);
  }

  #play(update: Of<"update">): void {
    const view = update.view;
    if (view.phase === "handOver") {
      if (this.#readyHand !== view.handNo) this.say({ t: "ready" });
      this.#readyHand = view.handNo;
      return;
    }
    // Only on its turn: a lay-down out of turn (R-068) may race the turn's move and be refused, which these tests of
    // the server's events don't want; the host's tests cover it.
    if (view.turn !== view.seat) return;
    const at = update.n + update.events.length;
    // The bot bids and names trump (quick); in play it takes the first legal move, as the bot's search for the first
    // tricks (R-059) runs here on the server's own thread and would hold up the server under test.
    const action = view.phase === "play" ? (view.legal[0] ?? null) : chooseAction(view);
    if (action === null || at === this.#actedAt) return;
    this.#actedAt = at;
    this.say({ t: "act", action });
  }
}

export type Table = readonly [WsClient, WsClient, WsClient, WsClient];

/** A room with four players, the game started, every client playing with the bot. */
export async function fullTable(url: string): Promise<Table> {
  const ann = await WsClient.open(url);
  ann.say({ t: "create", name: "Ann", options: DEFAULT_OPTIONS });
  const { code } = await ann.wait("joined");
  const join = async (name: string): Promise<WsClient> => {
    const client = await WsClient.open(url);
    client.say({ t: "join", code, name });
    await client.wait("joined");
    return client;
  };
  const table: Table = [ann, await join("Bea"), await join("Cy"), await join("Di")];
  for (const c of table) c.autoplay();
  ann.say({ t: "start" });
  return table;
}

/** Fails unless the events numbered from 0 run on without a gap or repeat. */
export function assertContinuous(events: readonly { readonly n: number }[]): void {
  events.forEach((e, i) => assert.equal(e.n, i, `event ${i} is numbered ${e.n}`));
}
