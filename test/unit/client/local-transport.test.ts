// The in-page transport over a fake host: messages are copied both ways and arrive on a later tick in the order sent,
// a reconnect lets what was already sent reach the host before it hears the close, and a host that closes a
// connection gets a new one unless whoever heard the drop already made one.

import assert from "node:assert/strict";
import test from "node:test";
import type { Connection } from "../../../src/host/room.ts";
import type { Session } from "../../../src/host/rooms.ts";
import type { ServerMessage } from "../../../src/protocol/messages.ts";
import type { Host } from "../../../src/client/net/local-transport.ts";
import { LocalTransport } from "../../../src/client/net/local-transport.ts";
import { listen } from "./fakes.ts";

/** A host that records each connection and what reached it. */
class FakeHost implements Host {
  readonly conns: Connection[] = [];
  readonly heard: string[] = [];

  connect(conn: Connection): Session {
    const n = this.conns.push(conn) - 1;
    return {
      receive: (raw) => void this.heard.push(`${n}:${(raw as { t: string }).t}`),
      closed: () => void this.heard.push(`${n}:closed`),
    };
  }

  conn(n: number): Connection {
    const found = this.conns[n];
    if (found === undefined) throw new Error(`no connection ${n}`);
    return found;
  }
}

class Rig {
  readonly runs: (() => void)[] = [];
  readonly host = new FakeHost();
  readonly heard: string[];
  readonly messages: ServerMessage[];
  readonly transport = new LocalTransport(this.host, (run) => void this.runs.push(run));

  constructor(reconnectOnDown = false) {
    ({ heard: this.heard, messages: this.messages } = listen(this.transport, reconnectOnDown));
  }

  drain(): void {
    while (this.runs.length > 0) this.runs.shift()?.();
  }
}

test("what the host sends is copied when sent, so changing it afterwards changes nothing the client got", () => {
  const rig = new Rig();
  rig.drain();
  const sent = { t: "chat" as const, seat: 1 as const, name: "Bo", text: "hi" };
  rig.host.conn(0).send(sent);
  sent.text = "changed";
  assert.deepEqual(rig.messages, [], "nothing arrives inside the host's call");
  rig.drain();
  assert.deepEqual(rig.messages, [{ ...sent, text: "hi" }]);
});

test("a reconnect lets what was already sent reach the host before it hears the close", () => {
  const rig = new Rig();
  rig.drain();
  rig.transport.send({ t: "leave" });
  rig.transport.reconnect();
  rig.transport.send({ t: "chat", text: "on the new one" });
  rig.drain();
  assert.deepEqual(rig.host.heard, ["0:leave", "0:closed", "1:chat"]);
  assert.deepEqual(rig.heard, ["open", "down", "open"]);
});

test("nothing the old connection's host still sends reaches the client after a reconnect", () => {
  const rig = new Rig();
  rig.drain();
  rig.transport.reconnect();
  rig.host.conn(0).send({ t: "chat", seat: 0, name: "A", text: "late" });
  rig.drain();
  assert.deepEqual(rig.messages, []);
});

test("a connection the host closes goes down and a new one opens", () => {
  const rig = new Rig();
  rig.drain();
  rig.host.conn(0).close();
  rig.drain();
  assert.deepEqual(rig.heard, ["open", "down", "open"]);
  assert.equal(rig.host.conns.length, 2);
});

test("a host's close that a down listener answers with its own reconnect opens one connection, not two", () => {
  const rig = new Rig(true);
  rig.drain();
  rig.host.conn(0).close();
  rig.drain();
  assert.equal(rig.host.conns.length, 2);
  assert.deepEqual(rig.heard, ["open", "down", "open"]);
});

test("after stop nothing is sent, no connection is made, and the host hears the close", () => {
  const rig = new Rig();
  rig.drain();
  rig.transport.stop();
  rig.transport.send({ t: "leave" });
  rig.transport.reconnect();
  rig.drain();
  assert.deepEqual(rig.host.heard, ["0:closed"]);
  assert.equal(rig.host.conns.length, 1);
});

test("a reconnect whose down listener reconnects too makes one new connection", () => {
  const rig = new Rig(true);
  rig.drain();
  rig.transport.reconnect();
  rig.drain();
  assert.equal(rig.host.conns.length, 2);
  assert.deepEqual(rig.host.heard, ["0:closed"]);
});

test("connections remade before they open never went up, so nobody hears them go down", () => {
  const rig = new Rig();
  rig.transport.reconnect();
  rig.transport.reconnect();
  rig.drain();
  assert.deepEqual(rig.heard, ["open"]);
  assert.equal(rig.host.conns.length, 3);
  assert.deepEqual(rig.host.heard, ["0:closed", "1:closed"]);
});
