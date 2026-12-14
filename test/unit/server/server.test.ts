// Whole games against a real server: four WebSocket clients playing with the bot, a player whose connection drops,
// and the server restarting in the middle of a game, also from a room file older than what players saw.

import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fromSaved } from "../../../src/host/saved.ts";
import type { Live, Table } from "./live.ts";
import { assertContinuous, fullTable, live, WsClient } from "./live.ts";

/** A new connection for `old`'s seat, resumed after the last event `old` got, and playing with the bot. */
async function takeBack(url: string, old: WsClient): Promise<WsClient> {
  const { code, token } = old.last("joined");
  const next = await WsClient.open(url);
  next.say({ t: "resume", code, token, after: old.lastEvent });
  await next.wait("joined");
  next.autoplay();
  return next;
}

/** The events one player saw across all their connections, in order. */
function seen(...connections: readonly WsClient[]): { readonly n: number }[] {
  return connections.flatMap((c) => c.events);
}

/** The file's bytes, once the server has written it (it saves a moment after a change). */
async function fileOnceWritten(file: string): Promise<Buffer> {
  for (let tries = 0; !existsSync(file); tries++) {
    assert.ok(tries < 500, `${file} was never written`);
    await sleep(10);
  }
  return readFileSync(file);
}

async function allOver(clients: readonly WsClient[]): Promise<void> {
  await Promise.all(clients.map((c) => c.gameOver()));
}

test("four players play a whole game, and each gets every event once and in order", async (t: TestContext) => {
  const server = await live(t);
  const table: Table = await fullTable(server.url);
  await allOver(table);
  const counts = table.map((c) => c.events.length);
  for (const c of table) assertContinuous(c.events);
  assert.ok(
    counts.every((n) => n === counts[0]),
    `event counts differ: ${counts.join(", ")}`,
  );
  assert.ok(table.every((c) => c.all("error").length === 0));
});

test("a player whose connection drops takes the seat back and misses nothing", async (t: TestContext) => {
  const server = await live(t);
  const [ann, bea, cy, di] = await fullTable(server.url);
  await bea.wait("update", (u) => u.n > 20);
  bea.ws.terminate();
  await bea.closed;
  const back = await takeBack(server.url, bea);
  await allOver([ann, back, cy, di]);
  assertContinuous(seen(bea, back));
  assert.equal(seen(bea, back).length, ann.events.length);
});

test("the old connection is told and closed when the seat is taken back on a new one", async (t: TestContext) => {
  const server = await live(t);
  const [, bea] = await fullTable(server.url);
  await bea.wait("update");
  await takeBack(server.url, bea);
  assert.equal((await bea.wait("error")).reason, "replaced");
  await bea.closed;
});

test("a game goes on after the server restarts: rooms come back from disk and players resume", async (t: TestContext) => {
  const first = await live(t);
  const before = await fullTable(first.url);
  await Promise.all(before.map((c) => c.wait("update", (u) => u.n > 30)));
  await first.stop();
  await Promise.all(before.map((c) => c.closed));
  const second = await live(t, { dataDir: first.config.dataDir });
  const players = await Promise.all(before.map(async (old) => ({ old, back: await takeBack(second.url, old) })));
  await allOver(players.map((p) => p.back));
  for (const { old, back } of players) assertContinuous(seen(old, back));
});

test("after a restart from an older room file, players start again from the view and play on", async (t: TestContext) => {
  const first = await live(t);
  const before = await fullTable(first.url);
  const file = join(first.config.dataDir, `${before[0].last("joined").code}.json`);
  await Promise.all(before.map((c) => c.wait("update", (u) => u.n > 20)));
  const older = await fileOnceWritten(file);
  const saved = fromSaved(JSON.parse(older.toString("utf8")));
  if (typeof saved === "string" || saved.match === null) throw new Error("the older file should hold the game");
  const savedAt = saved.match.nextEvent;
  await Promise.all(before.map((c) => c.wait("update", (u) => u.n > savedAt + 30)));
  await first.stop();
  await Promise.all(before.map((c) => c.closed));
  writeFileSync(file, older);
  const second = await live(t, { dataDir: first.config.dataDir });
  const backs = await Promise.all(before.map((old) => takeBack(second.url, old)));
  for (const [i, back] of backs.entries()) {
    const reset = back.all("update")[0];
    if (reset === undefined) throw new Error("the resumed player should be sent the view");
    assert.ok(reset.n <= (before[i]?.lastEvent ?? -1), `update ${reset.n} is not after event ${before[i]?.lastEvent}`);
    // The client resets from the view and numbers on from where the room file left off. A player who comes back
    // after another has already moved on the restarted server is also sent those moves (room.ts eventsForResume):
    // the test once expected none, and failed whenever a player took their turn before the last one was back.
    assert.equal(reset.n, savedAt, "the events start where the room file left off");
  }
  await allOver(backs);
  for (const back of backs) back.events.forEach((e, i) => assert.equal(e.n, (back.all("update")[0]?.n ?? 0) + i));
});

/** Ann hosting a Tennessee 51 game with Bo and four bots, both playing with the bot, some way into it; and its file. */
async function twoPlaying(server: Live): Promise<{ ann: WsClient; bo: WsClient; file: string }> {
  const ann = await WsClient.open(server.url);
  ann.say({ t: "create", game: "tn51", name: "Ann", options: {} });
  const { code } = await ann.wait("joined");
  const bo = await WsClient.open(server.url);
  bo.say({ t: "join", code, name: "Bo" });
  await bo.wait("joined");
  ann.autoplay();
  bo.autoplay();
  ann.say({ t: "start" });
  await ann.wait("update", (u) => u.n > 10);
  const file = join(server.config.dataDir, `${code}.json`);
  await fileOnceWritten(file);
  return { ann, bo, file };
}

/** The file's saved room once `done` holds for it (the server saves a moment after a change), or null once removed. */
async function savedOnce(file: string, done: (saved: Record<string, unknown> | null) => boolean): Promise<void> {
  for (let tries = 0; ; tries++) {
    const saved = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>) : null;
    if (done(saved)) return;
    assert.ok(tries < 500, `${file} never got there`);
    await sleep(10);
  }
}

test("when the guest and then the host leave a hosted game from the menu, its room file goes", async (t: TestContext) => {
  const server = await live(t);
  const { ann, bo, file } = await twoPlaying(server);
  bo.say({ t: "leave" });
  ann.say({ t: "leave" });
  await savedOnce(file, (saved) => saved === null);
});

test("when the host of a hosted game drops last, its file is kept and says since when nobody is there", async (t: TestContext) => {
  const server = await live(t);
  const { ann, bo, file } = await twoPlaying(server);
  bo.say({ t: "leave" });
  ann.ws.terminate();
  await savedOnce(file, (saved) => typeof saved?.emptySince === "number");
});
