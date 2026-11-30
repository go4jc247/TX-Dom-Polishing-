// The client's state as each message from the host changes it: an update carries the game on only from the event the
// client expects, and anything else resets it to the view; refusals that mean the seat is gone send it home.

import assert from "node:assert/strict";
import test from "node:test";
import type { ServerMessage } from "../../../src/protocol/messages.ts";
import type { ClientState, Received } from "../../../src/client/state/state.ts";
import {
  CHAT_KEPT,
  initialState,
  received,
  resumeAfter,
  wentDown,
  withoutRoom,
} from "../../../src/client/state/state.ts";
import { Client, host, table } from "../host/harness.ts";
import type { Of } from "../inbox.ts";

/** What a host really sends: a player who opened a room with three bots and started, then made a move. */
function hostMessages(): { readonly joined: Of<"joined">; readonly updates: readonly Of<"update">[] } {
  const t = table();
  const ann = host(t);
  ann.say({ t: "start" });
  for (let i = 0; i < 50 && ann.all("update").length < 3; i++) if (!ann.takeTurn()) t.clock.step();
  return { joined: ann.last("joined"), updates: ann.all("update") };
}

function feed(state: ClientState, messages: readonly ServerMessage[]): Received {
  let last: Received = { state, change: null };
  for (const m of messages) last = received(last.state, m);
  return last;
}

function update(updates: readonly Of<"update">[], i: number): Of<"update"> {
  const found = updates[i];
  if (found === undefined) throw new Error(`the host sent no update ${i}`);
  return found;
}

const online: ClientState = { ...initialState(null), link: "online" };

test("joining a room keeps its seat and clears an earlier problem", () => {
  const { joined } = hostMessages();
  const before: ClientState = { ...online, problem: { reason: "noRoom", message: "no such room" }, replaced: true };
  const { state, change } = received(before, joined);
  assert.deepEqual(state.seating, { code: joined.code, token: joined.token, seat: joined.seat });
  assert.equal(state.problem, null);
  assert.equal(state.replaced, false);
  assert.equal(change, null);
});

test("the first game's update starts with its deal, so it carries on with its events, as does the next one", () => {
  const { joined, updates } = hostMessages();
  const first = update(updates, 0);
  const second = update(updates, 1);
  assert.equal(first.events[0]?.type, "dealt");
  const a = feed(online, [joined, first]);
  assert.deepEqual(a.change, { kind: "events", first: first.n, events: first.events });
  assert.deepEqual(a.state.view, first.view);
  assert.equal(a.state.next, first.n + first.events.length);

  const b = received(a.state, second);
  assert.equal(second.n, a.state.next, "the host numbered the second update from where the first ended");
  assert.deepEqual(b.change, { kind: "events", first: second.n, events: second.events });
  assert.deepEqual(b.state.view, second.view);
  assert.equal(b.state.next, second.n + second.events.length);
});

test("a Texas Moon room's updates are taken like any game's: its first deal can be animated", () => {
  const t = table();
  const ann = new Client(t.rooms);
  ann.say({ t: "create", game: "moon", name: "Ann", options: {} });
  ann.say({ t: "start" });
  const moon = ann.last("update");
  assert.equal(moon.view.game, "moon");
  const joined = feed(online, [ann.last("joined")]);
  const { state, change } = received(joined.state, moon);
  assert.deepEqual(change, { kind: "events", first: moon.n, events: moon.events });
  assert.equal(state.view, moon.view);
});

test("an update with no events for a client holding no game, as after a reload, resets to its view", () => {
  const { joined, updates } = hostMessages();
  const later = update(updates, 1);
  const { state, change } = feed(online, [joined, { ...later, events: [] }]);
  assert.deepEqual(change, { kind: "reset" });
  assert.deepEqual(state.view, later.view);
  assert.equal(state.next, later.n);
});

test("a client holding no game that is sent a game part way through resets to its view", () => {
  const { joined, updates } = hostMessages();
  const { change } = feed(online, [joined, update(updates, 1)]);
  assert.deepEqual(change, { kind: "reset" });
});

test("an update that skips events resets the game to its view instead of animating a gap", () => {
  const { joined, updates } = hostMessages();
  const { state, change } = feed(online, [joined, update(updates, 0), update(updates, 2)]);
  assert.deepEqual(change, { kind: "reset" });
  assert.deepEqual(state.view, update(updates, 2).view);
});

test("an update that repeats events the client has resets too", () => {
  const { joined, updates } = hostMessages();
  const { state, change } = feed(online, [joined, update(updates, 0), update(updates, 1), update(updates, 1)]);
  assert.deepEqual(change, { kind: "reset" });
  const last = update(updates, 1);
  assert.equal(state.next, last.n + last.events.length);
});

test("a refusal meaning the seat is gone sends the client home with the problem, still online", () => {
  const { joined, updates } = hostMessages();
  const playing = feed(online, [joined, update(updates, 0)]).state;
  for (const reason of ["roomClosed", "noRoom", "badToken"] as const) {
    const { state } = received(playing, { t: "error", reason, message: "gone" });
    assert.deepEqual(state, { ...initialState(null), link: "online", problem: { reason, message: "gone" } }, reason);
  }
});

test("being replaced on another tab keeps the game but marks the seat as taken elsewhere", () => {
  const { joined, updates } = hostMessages();
  const playing = feed(online, [joined, update(updates, 0)]).state;
  const { state } = received(playing, { t: "error", reason: "replaced", message: "taken" });
  assert.equal(state.replaced, true);
  assert.deepEqual(state.seating, playing.seating);
  assert.deepEqual(state.view, playing.view);
  const later = received(state, { t: "error", reason: "tooFast", message: "slow down" }).state;
  assert.equal(later.replaced, true, "a later refusal doesn't clear it");
});

test("any other refusal is shown, ends the wait for an entry, and the seat is kept", () => {
  const { joined } = hostMessages();
  const seated = received(online, joined).state;
  const { state } = received(seated, { t: "error", reason: "notLeader", message: "only the leader" });
  assert.deepEqual(state.problem, { reason: "notLeader", message: "only the leader" });
  assert.deepEqual(state.seating, seated.seating);
  assert.equal(state.replaced, false);

  const entering: ClientState = { ...online, waiting: "entry" };
  const full = received(entering, { t: "error", reason: "roomFull", message: "full" }).state;
  assert.equal(full.waiting, null);
  assert.equal(full.problem?.reason, "roomFull");
});

test("a joined answers the wait; the same room is kept, and a new room starts with nothing of the old one", () => {
  const { joined, updates } = hostMessages();
  const playing = feed({ ...online, waiting: "resume" }, [joined, update(updates, 0)]).state;
  assert.equal(playing.waiting, null);
  const chatted = received(playing, { t: "chat", seat: 0, name: "Ann", text: "hi" }).state;

  const moved = received(chatted, { ...joined, seat: 2 }).state;
  assert.equal(moved.seating?.seat, 2);
  assert.deepEqual(moved.view, chatted.view);
  assert.deepEqual(moved.chat, chatted.chat);

  const other = received(chatted, { ...joined, code: "ZZZZZ" }).state;
  assert.equal(other.seating?.code, "ZZZZZ");
  assert.deepEqual([other.room, other.view, other.next, other.chat], [null, null, null, []]);
});

test("a resume refused for a reason that leaves the seat, or a seat the connection lost, keeps waiting to resume", () => {
  const { joined } = hostMessages();
  const seated = received(online, joined).state;
  const resuming = received({ ...seated, waiting: "resume" }, { t: "error", reason: "tooFast", message: "slow" }).state;
  assert.equal(resuming.waiting, "resume");
  assert.equal(resuming.problem, null, "the player sees only the wait");
  assert.deepEqual(resuming.seating, seated.seating);

  const lost = received(seated, { t: "error", reason: "notInRoom", message: "no seat here" }).state;
  assert.equal(lost.waiting, "resume");
  assert.equal(lost.problem, null);
});

test("a resume refused for any other reason lets the seat go and says why, so it isn't asked again", () => {
  const { joined, updates } = hostMessages();
  const resuming: ClientState = { ...feed(online, [joined, update(updates, 0)]).state, waiting: "resume" };
  const { state } = received(resuming, { t: "error", reason: "badMessage", message: "not a join code" });
  assert.deepEqual(state, {
    ...initialState(null),
    link: "online",
    problem: { reason: "badMessage", message: "not a join code" },
  });

  const seated = received(online, joined).state;
  const fast = received(seated, { t: "error", reason: "tooFast", message: "slow down" }).state;
  assert.equal(fast.waiting, null, "too fast outside a resume is shown like any refusal");
  assert.equal(fast.problem?.reason, "tooFast");
});

test("a dropped connection ends the wait, and a create or join lost with it is reported", () => {
  const entering: ClientState = { ...online, waiting: "entry" };
  const lost = wentDown(entering);
  assert.equal(lost.link, "connecting");
  assert.equal(lost.waiting, null);
  assert.equal(lost.problem?.reason, "lost");

  const { joined } = hostMessages();
  const resuming: ClientState = { ...received(online, joined).state, waiting: "resume" };
  const down = wentDown(resuming);
  assert.deepEqual(down, { ...resuming, link: "connecting", waiting: null }, "a resume is simply asked again");
});

test("being replaced ends the wait to resume", () => {
  const { joined } = hostMessages();
  const resuming: ClientState = { ...received(online, joined).state, waiting: "resume" };
  const { state } = received(resuming, { t: "error", reason: "replaced", message: "taken" });
  assert.equal(state.waiting, null);
  assert.equal(state.replaced, true);
});

test("the room message is kept as it comes", () => {
  const t = table();
  const ann = host(t);
  const { state } = feed(online, [ann.last("joined"), ann.last("room")]);
  assert.deepEqual(state.room, ann.room);
});

test("room messages reaching a client with no seat are ignored", () => {
  const t = table();
  const ann = host(t);
  ann.say({ t: "start" });
  const messages: ServerMessage[] = [
    ann.last("room"),
    ann.last("update"),
    { t: "chat", seat: 0, name: "A", text: "x" },
  ];
  for (const message of messages)
    assert.deepEqual(received(online, message), { state: online, change: null }, message.t);
});

test("chat keeps only the latest lines", () => {
  const { joined } = hostMessages();
  const lines: ServerMessage[] = [joined];
  for (let i = 0; i < CHAT_KEPT + 5; i++) lines.push({ t: "chat", seat: 0, name: "Ann", text: `line ${i}` });
  const { state } = feed(online, lines);
  assert.equal(state.chat.length, CHAT_KEPT);
  assert.equal(state.chat[0]?.text, "line 5");
  assert.equal(state.chat.at(-1)?.text, `line ${CHAT_KEPT + 4}`);
});

test("leaving the room keeps the link and the last problem, and nothing else", () => {
  const { joined, updates } = hostMessages();
  const playing = feed(online, [joined, update(updates, 0)]).state;
  const problem = { reason: "tooFast", message: "slow down" } as const;
  assert.deepEqual(withoutRoom({ ...playing, problem }), { ...initialState(null), link: "online", problem });
});

test("a client resumes from the last event it holds, or with none", () => {
  const { joined, updates } = hostMessages();
  assert.equal(resumeAfter(received(online, joined).state), null);
  const playing = feed(online, [joined, update(updates, 0)]).state;
  assert.equal(resumeAfter(playing), (playing.next ?? 0) - 1);
});
