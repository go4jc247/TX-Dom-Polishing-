// The client controller over a transport the test drives: it resumes its seat on every new connection from the last
// event it holds, sends moves only on an open connection, queues one create or join for when it opens, remembers the
// seat across page loads, and stops resuming once the seat was taken elsewhere until the player takes it back.

import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { ClientState } from "../../../src/client/state/state.ts";
import { GameClient } from "../../../src/client/state/client.ts";
import { host, table } from "../host/harness.ts";
import type { Of } from "../inbox.ts";
import { FakeMemory, FakeTimers, FakeTransport } from "./fakes.ts";

const SEATING = { code: "ABCDE", token: "0".repeat(32), seat: 0 } as const;

/** A real first update from a host, for a game the client can then hold. */
function firstUpdate(): Of<"update"> {
  const t = table();
  const ann = host(t);
  ann.say({ t: "start" });
  return ann.last("update");
}

function setup(seating: typeof SEATING | null = null): {
  readonly transport: FakeTransport;
  readonly memory: FakeMemory;
  readonly timers: FakeTimers;
  readonly client: GameClient;
} {
  const transport = new FakeTransport();
  const memory = new FakeMemory(seating);
  const timers = new FakeTimers();
  return { transport, memory, timers, client: new GameClient(transport, memory, timers.later) };
}

const resumes = (transport: FakeTransport): number => transport.sent.filter((m) => m.t === "resume").length;

test("a new client with no seat waits for a connection and sends nothing when it opens", () => {
  const { transport, client } = setup();
  assert.equal(client.state.link, "connecting");
  transport.open();
  assert.equal(client.state.link, "online");
  assert.deepEqual(transport.sent, []);
});

test("a reloaded page resumes the remembered seat with no events, so it is sent the view only", () => {
  const { transport, client } = setup(SEATING);
  assert.deepEqual(client.state.seating, SEATING);
  transport.open();
  assert.deepEqual(transport.sent, [{ t: "resume", code: SEATING.code, token: SEATING.token, after: null }]);
});

test("after a dropped connection the client resumes from the last event it holds", () => {
  const { transport, client } = setup(SEATING);
  transport.open();
  const update = firstUpdate();
  transport.deliver(update);
  transport.down();
  assert.equal(client.state.link, "connecting");
  transport.open();
  const last = update.n + update.events.length - 1;
  assert.deepEqual(transport.sent.at(-1), { t: "resume", code: SEATING.code, token: SEATING.token, after: last });
});

test("moves are sent only while online, seated and answered, and never queued for later", () => {
  const { transport, client } = setup(SEATING);
  assert.equal(client.ready(), false, "not online yet");
  transport.open();
  assert.equal(client.state.waiting, "resume");
  assert.equal(client.chat("early"), false, "the host hasn't answered the resume");
  transport.deliver({ t: "joined", ...SEATING });
  assert.equal(client.chat("hi"), true);
  transport.down();
  assert.equal(client.start(), false, "the connection went down");
  transport.open();
  assert.deepEqual(
    transport.sent.filter((m) => m.t !== "resume"),
    [{ t: "chat", text: "hi" }],
  );

  const home = setup();
  home.transport.open();
  assert.equal(home.client.sit(1), false, "not in a room");
  assert.deepEqual(home.transport.sent, []);
});

test("a create asked for while connecting is sent once the connection opens", () => {
  const { transport, client } = setup();
  assert.equal(client.create("Ann", "t42", DEFAULT_OPTIONS), true);
  assert.deepEqual(transport.sent, []);
  transport.open();
  assert.deepEqual(transport.sent, [{ t: "create", game: "t42", name: "Ann", options: DEFAULT_OPTIONS }]);
  transport.down();
  transport.open();
  assert.equal(transport.sent.length, 1, "it is sent only once");
});

test("a create names the game chosen: a Tennessee 51 room is asked for as tn51", () => {
  const { transport, client } = setup();
  transport.open();
  assert.equal(client.create("Ann", "tn51", DEFAULT_OPTIONS), true);
  assert.deepEqual(transport.sent, [{ t: "create", game: "tn51", name: "Ann", options: DEFAULT_OPTIONS }]);
});

test("a second create or join waits until the host answers the first", () => {
  const { transport, client } = setup();
  transport.open();
  assert.equal(client.join("ABCDE", "Bo"), true);
  assert.equal(client.join("ABCDE", "Bo"), false, "the first is still unanswered");
  transport.deliver({ t: "error", reason: "noRoom", message: "no such room" });
  assert.equal(client.join("FGHJK", "Bo"), true, "the host refused the first");
  assert.deepEqual(
    transport.sent.map((m) => m.t),
    ["join", "join"],
  );
  transport.down();
  transport.open();
  assert.equal(client.join("FGHJK", "Bo"), true, "a lost connection may have lost the answer");
});

test("only the newest create or join waits for the connection, and none once seated", () => {
  const { transport, client } = setup();
  client.create("Ann", "t42", DEFAULT_OPTIONS);
  client.join("ABCDE", "Ann");
  transport.open();
  assert.deepEqual(transport.sent, [{ t: "join", code: "ABCDE", name: "Ann" }]);
  transport.deliver({ t: "joined", ...SEATING });
  assert.equal(client.create("Ann", "t42", DEFAULT_OPTIONS), false);
});

test("the seat is remembered when the host gives it and forgotten when the player leaves", () => {
  const { transport, memory, client } = setup();
  transport.open();
  client.create("Ann", "t42", DEFAULT_OPTIONS);
  transport.deliver({ t: "joined", ...SEATING });
  assert.deepEqual(memory.seating, SEATING);
  const saves = memory.saves;
  transport.deliver({ t: "chat", seat: 0, name: "Ann", text: "hi" });
  assert.equal(memory.saves, saves, "only a change of seat is saved");

  client.leave();
  assert.deepEqual(transport.sent.at(-1), { t: "leave" });
  assert.equal(memory.seating, null);
  assert.equal(client.state.seating, null);
  assert.equal(client.state.link, "connecting", "leaving remakes the connection");
});

test("a seat the host no longer has is forgotten", () => {
  const { transport, memory, client } = setup(SEATING);
  transport.open();
  transport.deliver({ t: "error", reason: "badToken", message: "not your seat" });
  assert.equal(memory.seating, null);
  assert.equal(client.state.problem?.reason, "badToken");
});

test("once replaced the client stops resuming and sending until the player takes the seat back", () => {
  const { transport, client } = setup(SEATING);
  transport.open();
  transport.deliver({ t: "error", reason: "replaced", message: "taken on another tab" });
  assert.equal(client.chat("hi"), false);
  transport.down();
  transport.open();
  assert.equal(resumes(transport), 1, "no resume after being replaced");

  client.takeBack();
  assert.equal(client.state.replaced, false);
  assert.equal(client.state.problem, null);
  assert.equal(transport.reconnects, 1);
  transport.open();
  assert.equal(resumes(transport), 2);
});

test("take back does nothing unless the seat was taken elsewhere", () => {
  const { transport, client } = setup(SEATING);
  client.takeBack();
  assert.equal(transport.reconnects, 0);
});

test("wake makes a new connection, dismiss clears the problem, and stop stops the transport", () => {
  const { transport, client } = setup(SEATING);
  transport.open();
  client.wake();
  assert.equal(transport.reconnects, 1);
  transport.deliver({ t: "error", reason: "tooFast", message: "slow down" });
  client.dismiss();
  assert.equal(client.state.problem, null);
  client.stop();
  assert.equal(transport.stopped, true);
});

test("listeners hear every change with what the update did, until they unsubscribe", () => {
  const { transport, client } = setup(SEATING);
  const heard: [ClientState, unknown][] = [];
  const unsubscribe = client.subscribe((state, change) => void heard.push([state, change]));
  transport.open();
  transport.deliver({ t: "joined", ...SEATING });
  transport.deliver({ ...firstUpdate(), events: [] });
  assert.deepEqual(
    heard.map(([state, change]) => [state.link, state.waiting, change]),
    [
      ["online", "resume", null],
      ["online", null, null],
      ["online", null, { kind: "reset" }],
    ],
  );
  unsubscribe();
  transport.down();
  assert.equal(heard.length, 3);
});

test("a listener that moves on hearing the connection open can't get in ahead of the resume", () => {
  const { transport, client } = setup(SEATING);
  client.subscribe((state) => {
    if (state.link === "online") client.chat("back");
  });
  transport.open();
  assert.deepEqual(
    transport.sent.map((m) => m.t),
    ["resume"],
  );
});

test("a resume the host refuses as malformed lets the seat go and says why", () => {
  const { transport, timers, memory, client } = setup(SEATING);
  transport.open();
  transport.deliver({ t: "error", reason: "badMessage", message: "that is not a join code" });
  assert.equal(memory.seating, null);
  assert.equal(client.state.seating, null);
  assert.equal(client.state.waiting, null);
  assert.equal(client.state.problem?.reason, "badMessage");
  assert.deepEqual(timers.waiting, []);
});

test("a create lost to a dropped connection is reported, so the player can try again", () => {
  const { transport, client } = setup();
  transport.open();
  client.create("Ann", "t42", DEFAULT_OPTIONS);
  transport.down();
  assert.equal(client.state.waiting, null);
  assert.equal(client.state.problem?.reason, "lost");
  transport.open();
  assert.equal(client.create("Ann", "t42", DEFAULT_OPTIONS), true);
});

test("a refused resume is asked again after a pause that grows, until the host answers", () => {
  const { transport, timers, client } = setup(SEATING);
  transport.open();
  for (const ms of [1_000, 2_000, 4_000, 8_000, 8_000]) {
    transport.deliver({ t: "error", reason: "tooFast", message: "slow down" });
    assert.deepEqual(timers.waiting, [ms]);
    assert.equal(client.state.problem, null);
    timers.runAll();
  }
  assert.equal(resumes(transport), 6);
  transport.deliver({ t: "joined", ...SEATING });
  transport.deliver({ t: "error", reason: "notInRoom", message: "no seat here" });
  assert.deepEqual(timers.waiting, [1_000], "a seat the connection lost is resumed, from the shortest pause again");
  timers.runAll();
  assert.equal(resumes(transport), 7);
});

test("a pending resume is dropped with its connection, and the new connection resumes at once", () => {
  const { transport, timers } = setup(SEATING);
  transport.open();
  transport.deliver({ t: "error", reason: "tooFast", message: "slow down" });
  transport.down();
  assert.deepEqual(timers.waiting, []);
  transport.open();
  assert.equal(resumes(transport), 2);
});

test("leaving makes a new connection, so nothing still on its way puts the client back in the room", () => {
  const { transport, memory, client } = setup(SEATING);
  transport.open();
  transport.deliver({ t: "joined", ...SEATING });
  client.leave();
  assert.equal(transport.reconnects, 1);
  const home = client.state;
  transport.deliver(host(table()).last("room"));
  transport.deliver(firstUpdate());
  transport.deliver({ t: "chat", seat: 1, name: "Bo", text: "hi" });
  assert.equal(client.state, home);
  assert.equal(memory.seating, null);
  transport.open();
  assert.equal(resumes(transport), 1, "the new connection resumes nothing");

  const fresh = setup();
  fresh.transport.open();
  fresh.client.leave();
  assert.equal(fresh.transport.reconnects, 0, "nothing to cut off on the home screen");
});

test("leaving while a join is unanswered drops the join and makes a new connection", () => {
  const { transport, client } = setup();
  transport.open();
  client.join("ABCDE", "Bo");
  client.leave();
  assert.equal(client.state.waiting, null);
  assert.equal(transport.reconnects, 1);
  assert.deepEqual(
    transport.sent.map((m) => m.t),
    ["join"],
  );
});

test("wake doesn't make a new connection while a create or join is unanswered", () => {
  const { transport, client } = setup();
  transport.open();
  client.create("Ann", "t42", DEFAULT_OPTIONS);
  client.wake();
  assert.equal(transport.reconnects, 0);
  transport.deliver({ t: "joined", ...SEATING });
  client.wake();
  assert.equal(transport.reconnects, 1);
});

/** Two updates in a row from a real host: the first of a game, and the one after the next move. */
function twoUpdates(): [Of<"update">, Of<"update">] {
  const t = table();
  const ann = host(t);
  ann.say({ t: "start" });
  const first = ann.last("update");
  while (ann.all("update").length < 2) if (!ann.takeTurn()) t.clock.step();
  const second = ann.last("update");
  return [first, second];
}

test("a move refused after another player's move overtook it is dropped quietly; one refused as it stood shows (R-068)", () => {
  const [first, second] = twoUpdates();
  const refusal = { t: "error", reason: "wrongPhase", message: "Can't play during handOver" } as const;
  /** A client holding the game's first update that has just made a move. */
  const moved = (): ReturnType<typeof setup> => {
    const seated = setup(SEATING);
    seated.transport.open();
    seated.transport.deliver({ t: "joined", ...SEATING });
    seated.transport.deliver(first);
    assert.equal(seated.client.act({ type: "pass" }), true);
    return seated;
  };
  const overtaken = moved();
  overtaken.transport.deliver(second);
  overtaken.transport.deliver(refusal);
  assert.equal(overtaken.client.state.problem, null, "the table already shows why");
  const stood = moved();
  stood.transport.deliver(refusal);
  assert.equal(stood.client.state.problem?.reason, "wrongPhase");
});

test("create, join and resume carry who the player is, for the game logs (R-086)", () => {
  const who = { tag: "AB12CD34EF", device: "iPhone" };
  const transport = new FakeTransport();
  const timers = new FakeTimers();
  const client = new GameClient(transport, new FakeMemory(SEATING), timers.later, () => who);
  transport.open();
  assert.deepEqual(transport.sent, [{ t: "resume", code: SEATING.code, token: SEATING.token, after: null, who }]);
  const fresh = new FakeTransport();
  const other = new GameClient(fresh, new FakeMemory(null), timers.later, () => who);
  fresh.open();
  other.join("BCDFG", "Ann");
  assert.deepEqual(fresh.sent.at(-1), { t: "join", code: "BCDFG", name: "Ann", who });
  void client;
});
