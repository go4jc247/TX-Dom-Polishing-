// Which screen shows for each way of playing and client state, and when an online player is out of the game.

import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { RoomInfo, RoomPhase } from "../../../src/protocol/messages.ts";
import type { ClientState, Seating } from "../../../src/client/state/state.ts";
import { initialState } from "../../../src/client/state/state.ts";
import { gone, screenOf } from "../../../src/client/ui/route.ts";

const SEAT: Seating = { code: "ABCDE", token: "t", seat: 0 };
const PROBLEM = { reason: "lost", message: "Try again." } as const;

function room(phase: RoomPhase): RoomInfo {
  const bot = { kind: "bot" } as const;
  return {
    code: "ABCDE",
    game: "t42",
    phase,
    leader: 0,
    options: DEFAULT_OPTIONS,
    seats: [{ kind: "human", name: "Ann", connected: true, covered: false }, bot, bot, bot],
    series: null,
    offer: null,
  };
}

function seated(phase: RoomPhase): ClientState {
  return { ...initialState(SEAT), link: "online", room: room(phase) };
}

test("home mode, or no client, shows home", () => {
  assert.equal(screenOf("home", seated("playing")), "home");
  assert.equal(screenOf("solo", null), "home");
  assert.equal(screenOf("online", null), "home");
});

test("single player shows its seats to pick the bots before the game (R-098), and the table otherwise", () => {
  assert.equal(screenOf("solo", initialState(null)), "game");
  assert.equal(screenOf("solo", seated("lobby")), "lobby");
  assert.equal(screenOf("solo", seated("playing")), "game");
  assert.equal(screenOf("solo", seated("over")), "game");
});

test("online shows the lobby before the game, the table after, and home without a seat", () => {
  assert.equal(screenOf("online", seated("lobby")), "lobby");
  assert.equal(screenOf("online", seated("playing")), "game");
  assert.equal(screenOf("online", seated("over")), "game");
  assert.equal(screenOf("online", { ...initialState(null), link: "online" }), "home");
});

test("an online player is gone only with a live link, no seat, no entry waiting and no problem", () => {
  const out: ClientState = { ...initialState(null), link: "online" };
  assert.equal(gone(out), true);
  assert.equal(gone({ ...out, link: "connecting" }), false, "a create or join may be held for the connection");
  assert.equal(gone({ ...out, seating: SEAT }), false);
  assert.equal(gone({ ...out, waiting: "entry" }), false);
  assert.equal(gone({ ...out, problem: PROBLEM }), false);
});
