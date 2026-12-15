// The room before and between games, and the refusals: creating and joining by code, seats, leaving, the leader,
// grace in the lobby, chat, and every message the host must turn down.

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { Reason } from "../../../src/protocol/messages.ts";
import { Client, host, joiner, onDisk, PACING, table } from "./harness.ts";

function lastError(client: Client): Reason {
  return client.last("error").reason;
}

test("the creator sits in seat 0, leads the room and gets a code and a token", () => {
  const t = table();
  const ann = host(t);
  assert.equal(ann.seat, 0);
  assert.match(ann.token, /^[0-9a-f]{32}$/);
  assert.equal(ann.room.leader, 0);
  assert.equal(ann.room.phase, "lobby");
  assert.deepEqual(ann.room.seats[0], { kind: "human", name: "Ann", connected: true, covered: false });
  assert.deepEqual(ann.room.seats[1], { kind: "empty" });
  assert.equal(t.rooms.size, 1);
});

test("players join by code, in any case, into the next open seat, and everyone hears", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code.toLowerCase(), "  Bo ");
  assert.equal(bo.seat, 1);
  assert.notEqual(bo.token, ann.token);
  assert.deepEqual(ann.room.seats[1], { kind: "human", name: "Bo", connected: true, covered: false });
  assert.deepEqual(bo.room, ann.room);
});

test("a fifth player, a wrong code, and a join during a game are refused", () => {
  const t = table();
  const ann = host(t);
  const code = ann.room.code;
  for (const name of ["Bo", "Cy", "Di"]) joiner(t, code, name);
  assert.equal(lastError(joiner(t, code, "Ed")), "roomFull");
  assert.equal(lastError(joiner(t, code === "BBBBB" ? "CCCCC" : "BBBBB", "Ed")), "noRoom");

  const other = host(t);
  other.say({ t: "start" });
  assert.equal(lastError(joiner(t, other.room.code, "Ed")), "inProgress");
});

test("two rooms never share a code", () => {
  const t = table();
  const first = host(t);
  t.random.codes.push(first.room.code, first.room.code);
  const second = host(t);
  assert.notEqual(second.room.code, first.room.code);
  assert.equal(t.rooms.size, 2);
});

test("bad messages are refused with a reason and change nothing", () => {
  const t = table();
  const stranger = new Client(t.rooms);
  for (const raw of [null, [], "start", { t: "fly" }, { t: "join", code: "AAAAA", name: "Ed" }]) {
    stranger.say(raw);
    assert.equal(lastError(stranger), "badMessage");
  }
  stranger.say({ t: "start" });
  assert.equal(lastError(stranger), "notInRoom");

  const ann = host(t);
  ann.say({ t: "create", name: "Ann", options: DEFAULT_OPTIONS });
  assert.equal(lastError(ann), "alreadyInRoom");
  ann.say({ t: "chat", text: "\u0007" });
  assert.equal(lastError(ann), "badMessage");
  assert.equal(t.rooms.size, 1);
});

test("only the leader starts, and nobody acts or readies before a game", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  bo.say({ t: "start" });
  assert.equal(lastError(bo), "notLeader");
  bo.say({ t: "act", action: { type: "pass" } });
  assert.equal(lastError(bo), "notPlaying");
  bo.say({ t: "ready" });
  assert.equal(lastError(bo), "wrongPhase");
  assert.equal(ann.room.phase, "lobby");
});

test("a player moves to an empty seat and keeps their token; a taken seat is refused", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  const token = bo.token;
  bo.say({ t: "sit", seat: 3 });
  assert.equal(bo.seat, 3);
  assert.equal(bo.token, token);
  assert.deepEqual(ann.room.seats[1], { kind: "empty" });
  assert.equal(ann.room.seats[3]?.kind, "human");
  bo.say({ t: "sit", seat: 0 });
  assert.equal(lastError(bo), "seatTaken");

  ann.say({ t: "sit", seat: 2 });
  assert.equal(ann.room.leader, 2, "the leader stays leader in their new seat");
});

test("a seat the room's table doesn't have is refused: Texas 42 has seats 0 to 3", () => {
  const t = table();
  const ann = host(t);
  ann.say({ t: "sit", seat: 4 });
  assert.equal(lastError(ann), "badMessage");
  assert.equal(ann.seat, 0);
  assert.equal(ann.room.seats.length, 4);
});

test("seats are fixed once a game starts, and empty seats become bots", () => {
  const t = table();
  const ann = host(t);
  ann.say({ t: "start" });
  assert.equal(ann.room.phase, "playing");
  assert.deepEqual(ann.room.seats[2], { kind: "bot" });
  ann.say({ t: "sit", seat: 2 });
  assert.equal(lastError(ann), "inProgress");
  ann.say({ t: "start" });
  assert.equal(lastError(ann), "inProgress");
});

test("leaving frees the seat, the lead passes on, and the room closes when the last player goes", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  ann.say({ t: "leave" });
  assert.deepEqual(bo.room.seats[0], { kind: "empty" });
  assert.equal(bo.room.leader, 1);
  ann.say({ t: "start" });
  assert.equal(lastError(ann), "notInRoom", "a player who left has no room");

  bo.say({ t: "leave" });
  assert.equal(t.rooms.size, 0);
  assert.equal(lastError(joiner(t, bo.room.code, "Ed")), "noRoom");
});

test("while the leader is away the lead passes to someone connected, who keeps it", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  ann.drop();
  assert.equal(bo.room.leader, 1, "Bo can start without waiting out Ann's grace");
  const back = new Client(t.rooms);
  back.say({ t: "resume", code: ann.room.code, token: ann.token, after: 0 });
  assert.equal(back.room.leader, 1);
  bo.drop();
  assert.equal(back.room.leader, 0, "and back to Ann when Bo is away");
});

test("a connection that has closed is not heard", () => {
  const t = table();
  const ghost = new Client(t.rooms);
  ghost.drop();
  ghost.say({ t: "create", name: "Ed", options: DEFAULT_OPTIONS });
  assert.equal(ghost.received.length, 0);
  assert.equal(t.rooms.size, 0, "no room holds a seat for a dead connection");
});

test("a player who drops in the lobby keeps the seat through the grace period, then loses it", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  bo.drop();
  assert.deepEqual(ann.room.seats[1], { kind: "human", name: "Bo", connected: false, covered: false });
  t.clock.advance(PACING.graceMs - 1);
  assert.equal(ann.room.seats[1]?.kind, "human");
  t.clock.advance(1);
  assert.deepEqual(ann.room.seats[1], { kind: "empty" });

  ann.drop();
  t.clock.advance(PACING.graceMs);
  assert.equal(t.rooms.size, 0, "a room whose players all dropped closes when their grace runs out");
});

test("coming back inside the grace period keeps the seat", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  bo.drop();
  const back = new Client(t.rooms);
  back.say({ t: "resume", code: ann.room.code, token: bo.token, after: 0 });
  assert.equal(back.seat, 1);
  t.clock.advance(PACING.graceMs);
  assert.deepEqual(ann.room.seats[1], { kind: "human", name: "Bo", connected: true, covered: false });
  assert.equal(back.all("update").length, 0, "no game yet, so no update");
});

test("a wrong token, or a token from another room, is refused", () => {
  const t = table();
  const ann = host(t);
  const other = host(t);
  const stranger = new Client(t.rooms);
  stranger.say({ t: "resume", code: ann.room.code, token: other.token, after: 0 });
  assert.equal(lastError(stranger), "badToken");
  stranger.say({ t: "resume", code: ann.room.code, token: "f".repeat(32), after: 0 });
  assert.equal(lastError(stranger), "badToken");
});

test("chat goes to everyone in the room with the sender's seat and name, trimmed", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  const outsider = host(t);
  bo.say({ t: "chat", text: "  hi all " });
  const expected = { t: "chat", seat: 1, name: "Bo", text: "hi all" };
  assert.deepEqual(ann.last("chat"), expected);
  assert.deepEqual(bo.last("chat"), expected);
  assert.equal(outsider.all("chat").length, 0);
});

test("the leader picks the character of an empty seat's bot; it shows in the room, survives a restart, and others are refused", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  ann.say({ t: "botAs", seat: 2, character: "miss-pearl" });
  assert.deepEqual(ann.room.seats[2], { kind: "empty", character: "miss-pearl" });
  assert.deepEqual(bo.room.seats[2], { kind: "empty", character: "miss-pearl" });
  bo.say({ t: "botAs", seat: 3, character: "tex" });
  assert.equal(lastError(bo), "notLeader");
  ann.say({ t: "botAs", seat: 1, character: "tex" });
  assert.equal(lastError(ann), "seatTaken");
  ann.say({ t: "botAs", seat: 3, character: "nobody-yet" });
  assert.equal(lastError(ann), "badMessage");
  assert.deepEqual(onDisk(t, ann.room.code)["bots"], [null, null, "miss-pearl", null]);
  ann.say({ t: "start" });
  assert.deepEqual(ann.room.seats[2], { kind: "bot", character: "miss-pearl" });
  ann.say({ t: "botAs", seat: 3, character: "tex" });
  assert.equal(lastError(ann), "inProgress");
});
