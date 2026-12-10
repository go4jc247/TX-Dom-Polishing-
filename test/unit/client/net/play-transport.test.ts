// Playing a study deal yourself (bot analysis): the bid is made for you, the table offers you the trump and your
// plays, the bots play the rest, the hand you finish is kept, and Next Hand deals the same hand again.

import assert from "node:assert/strict";
import { test } from "node:test";
import { nextDeal, PlayTransport } from "../../../../src/client/net/play-transport.ts";
import type { ServerMessage } from "../../../../src/protocol/messages.ts";
import type { MyPlay } from "../../../../src/study/live.ts";
import { MY_PLAYS_KEY } from "../../../../src/study/live.ts";

function memory(): Pick<Storage, "getItem" | "setItem"> {
  const kept = new Map<string, string>();
  return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
}

/** Plays a hand through the transport: bots and waits run at once, and You take the first move the table offers. */
async function playHand(
  game: "tn51" | "moon",
  choice: string,
): Promise<{ got: ServerMessage[]; store: ReturnType<typeof memory>; t: PlayTransport }> {
  const queue: (() => void)[] = [];
  const got: ServerMessage[] = [];
  const store = memory();
  const spec =
    game === "tn51" ? { game, id: 2693, deal: 5, level: 34, choice } : { game, id: 15, deal: 5, level: 4, choice };
  const t = new PlayTransport(spec, store, (_ms, run) => (queue.push(run), () => undefined));
  t.start({
    open: () => t.send({ t: "create", game, name: "You", options: {} as never }),
    message: (m) => got.push(m),
    down: () => undefined,
  });
  await new Promise((r) => setTimeout(r, 10));
  for (let guard = 0; guard < 500; guard++) {
    const run = queue.shift();
    if (run !== undefined) {
      run();
      continue;
    }
    const last = got.findLast((m) => m.t === "update");
    if (last?.t !== "update" || last.view.legal.length === 0 || last.view.turn !== 0) break;
    t.send({ t: "act", action: last.view.legal[0] });
  }
  return { got, store, t };
}

test("You play a Tennessee 51 deal: dealt, your bid made for you, your moves taken, the hand kept", async () => {
  const { got, store } = await playHand("tn51", "3");
  assert.deepEqual(
    got.slice(0, 2).map((m) => m.t),
    ["joined", "room"],
  );
  const events = got.flatMap((m) => (m.t === "update" ? m.events : []));
  assert.equal(events[0]?.type, "dealt");
  assert.ok(events.some((e) => e.type === "bid" && e.seat === 0));
  assert.ok(events.some((e) => e.type === "handEnded"));
  const kept = JSON.parse(store.getItem(MY_PLAYS_KEY) ?? "[]") as MyPlay[];
  assert.equal(kept.length, 1);
  assert.ok(kept[0] !== undefined && kept[0].moves.length >= 2, "the trump and at least one play");
  assert.deepEqual(kept[0]?.spec.id, 2693);
});

test("New Shuffle keeps your hand and moves to the study's next deal of it (Moon: the same widow)", () => {
  assert.equal(nextDeal({ game: "tn51", id: 1, deal: 5, level: 34, choice: "3" }), 6);
  assert.equal(nextDeal({ game: "tn51", id: 1, deal: 499, level: 34, choice: "3" }), 0);
  assert.equal(nextDeal({ game: "moon", id: 1, deal: 5, level: 4, choice: "0" }), 20);
  assert.equal(nextDeal({ game: "moon", id: 1, deal: 740, level: 4, choice: "0" }), 5);
});

test("New Shuffle deals the same Moon hand again, the others afresh", async () => {
  const { got, t, store } = await playHand("moon", "0");
  const firstDeal = got.find((m) => m.t === "update");
  t.send({ t: "ready" });
  const deals = got.filter((m) => m.t === "update" && m.events.some((e) => e.type === "dealt"));
  assert.equal(deals.length, 2);
  assert.ok(firstDeal?.t === "update" && deals[1]?.t === "update");
  assert.deepEqual([...deals[1].view.hand].sort(), [...firstDeal.view.hand].sort());
  assert.equal(t.nextLabel, "New Shuffle");
  assert.equal((JSON.parse(store.getItem(MY_PLAYS_KEY) ?? "[]") as MyPlay[]).length, 1);
});

test("Replay Deal deals the very same deal again", async () => {
  const { got, t, store } = await playHand("tn51", "3");
  const first = got.find((m) => m.t === "update" && m.events.some((e) => e.type === "dealt"));
  t.replayDeal();
  const deals = got.filter((m) => m.t === "update" && m.events.some((e) => e.type === "dealt"));
  assert.equal(deals.length, 2);
  assert.ok(first?.t === "update" && deals[1]?.t === "update");
  assert.deepEqual(deals[1].view.hand, first.view.hand);
  // The study deal, not the next one: the kept hand's deal number is the same.
  assert.equal((JSON.parse(store.getItem(MY_PLAYS_KEY) ?? "[]") as MyPlay[])[0]?.spec.deal, 5);
});
