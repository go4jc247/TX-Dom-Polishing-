// The online transport over fake sockets and a fake timer: it opens one socket, tries again after a growing pause
// when it drops, starts over at the shortest pause once one opens, ignores sockets it has let go of and frames that
// aren't messages, and reconnects or stops when told.

import assert from "node:assert/strict";
import test from "node:test";
import type { ServerMessage } from "../../../src/protocol/messages.ts";
import type { SocketDeps, SocketLike } from "../../../src/client/net/socket-transport.ts";
import { RETRY_MS, SocketTransport } from "../../../src/client/net/socket-transport.ts";
import { listen } from "./fakes.ts";

class FakeSocket implements SocketLike {
  onopen: ((ev: Event) => unknown) | null = null;
  onmessage: ((ev: MessageEvent) => unknown) | null = null;
  onclose: ((ev: CloseEvent) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;
  readonly sent: string[] = [];
  closed = false;
  /** The handlers as they were when the transport set them, so a test can fire one after the transport let go. */
  saved: Pick<FakeSocket, "onopen" | "onmessage" | "onclose" | "onerror"> | null = null;

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.closed = true;
  }

  open(): void {
    this.onopen?.({} as Event);
  }

  frame(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent);
  }

  drop(): void {
    this.onclose?.({} as CloseEvent);
  }

  fail(): void {
    this.onerror?.({} as Event);
  }
}

interface Pending {
  readonly ms: number;
  readonly run: () => void;
  cancelled: boolean;
}

class Rig implements SocketDeps {
  readonly sockets: FakeSocket[] = [];
  readonly timers: Pending[] = [];
  readonly heard: string[];
  readonly messages: ServerMessage[];
  readonly transport: SocketTransport;

  constructor(reconnectOnDown = false) {
    this.transport = new SocketTransport("wss://example.test/ws", this);
    ({ heard: this.heard, messages: this.messages } = listen(this.transport, reconnectOnDown));
  }

  openSocket(url: string): SocketLike {
    assert.equal(url, "wss://example.test/ws");
    const socket = new FakeSocket();
    this.sockets.push(socket);
    queueMicrotask(() => (socket.saved = { ...socket }));
    return socket;
  }

  later(ms: number, run: () => void): () => void {
    const timer: Pending = { ms, run, cancelled: false };
    this.timers.push(timer);
    return () => void (timer.cancelled = true);
  }

  get socket(): FakeSocket {
    const last = this.sockets.at(-1);
    if (last === undefined) throw new Error("no socket was opened");
    return last;
  }

  /** Runs the one pending retry, returning its pause. */
  retry(): number {
    const live = this.timers.filter((t) => !t.cancelled);
    assert.equal(live.length, 1, "exactly one retry is pending");
    const timer = live[0];
    if (timer === undefined) throw new Error("no retry");
    timer.cancelled = true;
    timer.run();
    return timer.ms;
  }

  get pendingRetries(): number {
    return this.timers.filter((t) => !t.cancelled).length;
  }
}

test("it opens one socket, says when it opens, and passes on messages and sends", () => {
  const rig = new Rig();
  assert.equal(rig.sockets.length, 1);
  rig.transport.send({ t: "ready" });
  assert.deepEqual(rig.socket.sent, [], "nothing is sent before the socket opens");
  rig.socket.open();
  assert.deepEqual(rig.heard, ["open"]);
  rig.transport.send({ t: "ready" });
  assert.deepEqual(rig.socket.sent, ['{"t":"ready"}']);
  rig.socket.frame('{"t":"chat","seat":0,"name":"Ann","text":"hi"}');
  assert.deepEqual(rig.messages, [{ t: "chat", seat: 0, name: "Ann", text: "hi" }]);
});

test("frames that aren't JSON objects with a type are ignored", () => {
  const rig = new Rig();
  rig.socket.open();
  for (const data of ["not json", "42", "null", '"text"', '{"no":"type"}', '{"t":7}', new ArrayBuffer(2)]) {
    rig.socket.frame(data);
  }
  assert.deepEqual(rig.messages, []);
});

test("after a drop it tries again after pauses that grow to a cap, and only says down for an open socket", () => {
  const rig = new Rig();
  rig.socket.open();
  rig.socket.drop();
  assert.deepEqual(rig.heard, ["open", "down"]);
  assert.equal(rig.socket.closed, true);
  const pauses: number[] = [];
  for (let i = 0; i < RETRY_MS.length + 2; i++) {
    pauses.push(rig.retry());
    rig.socket.fail();
  }
  assert.deepEqual(pauses, [...RETRY_MS, 4_000, 4_000]);
  assert.deepEqual(rig.heard, ["open", "down"], "sockets that never opened don't say down");
});

test("once a socket opens the next drop starts over at the shortest pause", () => {
  const rig = new Rig();
  rig.socket.fail();
  rig.retry();
  rig.socket.fail();
  assert.equal(rig.retry(), RETRY_MS[1]);
  rig.socket.open();
  rig.socket.drop();
  assert.equal(rig.retry(), RETRY_MS[0]);
});

test("a socket it has let go of can't open, deliver or drop anything", async () => {
  const rig = new Rig();
  await Promise.resolve();
  const old = rig.socket;
  rig.transport.reconnect();
  assert.equal(rig.sockets.length, 2);
  assert.equal(old.closed, true);
  old.saved?.onopen?.({} as Event);
  old.saved?.onmessage?.({ data: '{"t":"ready"}' } as MessageEvent);
  old.saved?.onclose?.({} as CloseEvent);
  assert.deepEqual(rig.heard, []);
  assert.deepEqual(rig.messages, []);
  assert.equal(rig.pendingRetries, 0, "the old socket's close started no retry");
});

test("reconnect drops an open socket at once and opens a new one, cancelling any pending try", () => {
  const rig = new Rig();
  rig.socket.open();
  rig.transport.reconnect();
  assert.deepEqual(rig.heard, ["open", "down"]);
  assert.equal(rig.sockets.length, 2);
  rig.socket.fail();
  assert.equal(rig.pendingRetries, 1);
  rig.transport.reconnect();
  assert.equal(rig.pendingRetries, 0);
  assert.equal(rig.sockets.length, 3);
});

test("stop closes the socket, cancels any try and ignores reconnect from then on", () => {
  const rig = new Rig();
  rig.socket.open();
  rig.transport.stop();
  assert.deepEqual(rig.heard, ["open", "down"]);
  assert.equal(rig.socket.closed, true);
  assert.equal(rig.pendingRetries, 0);
  rig.transport.reconnect();
  assert.equal(rig.sockets.length, 1);

  const waiting = new Rig();
  waiting.socket.fail();
  waiting.transport.stop();
  assert.equal(waiting.pendingRetries, 0);
});

test("a drop that a down listener answers with its own reconnect opens one socket, and no retry", () => {
  const rig = new Rig(true);
  rig.socket.open();
  rig.socket.drop();
  assert.equal(rig.sockets.length, 2);
  assert.equal(rig.pendingRetries, 0);
});

test("a reconnect whose down listener reconnects too ends with one open try", () => {
  const rig = new Rig(true);
  rig.socket.open();
  rig.transport.reconnect();
  assert.equal(rig.sockets.length, 2);
  assert.equal(rig.sockets[0]?.closed, true);
});
