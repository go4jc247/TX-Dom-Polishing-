// The whole online path as the phone runs it: client controllers over the real WebSocket transport (Node's built-in
// WebSocket, as in a browser) to a real server. Two people and two bots play a game to the end while one person's
// connection is cut and remade, and a reloaded page carries on from the view.

import assert from "node:assert/strict";
import test from "node:test";
import type { TestContext } from "node:test";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import { SocketTransport } from "../../../src/client/net/socket-transport.ts";
import { GameClient } from "../../../src/client/state/client.ts";
import type { ClientState } from "../../../src/client/state/state.ts";
import { live, onEnd } from "../server/live.ts";
import { FakeMemory } from "./fakes.ts";

/** How long a step may take: a whole game of searching bots (R-042) takes seconds, more while other tests run. */
const WAIT_MS = 30_000;

/** A person on a phone: a client that plays its own seat with the bot as soon as it is its move. */
class Phone {
  readonly client: GameClient;
  readonly memory: FakeMemory;
  resets = 0;
  #readyHand = -1;
  #movedOn: unknown = null;

  constructor(t: TestContext, url: string, memory = new FakeMemory()) {
    this.memory = memory;
    this.client = new GameClient(new SocketTransport(`ws://${url}/ws`), memory);
    onEnd(t, () => this.client.stop());
    this.client.subscribe((state, change) => {
      if (change?.kind === "reset") this.resets += 1;
      this.#play(state);
    });
  }

  /** Resolves once `test` holds for the client's state. */
  until(test: (s: ClientState) => boolean, what: string): Promise<ClientState> {
    if (test(this.client.state)) return Promise.resolve(this.client.state);
    return new Promise((done, fail) => {
      const timer = setTimeout(() => (stop(), fail(new Error(`timed out waiting for ${what}`))), WAIT_MS);
      const stop = this.client.subscribe((state) => {
        if (!test(state)) return;
        clearTimeout(timer);
        stop();
        done(state);
      });
    });
  }

  /** Moves once for each view, once the room is playing (the room message may come after the game's first update). */
  #play(state: ClientState): void {
    const view = state.view;
    if (view === null || view === this.#movedOn || state.room?.phase !== "playing") return;
    this.#movedOn = view;
    if (view.phase !== "handOver") {
      const action = chooseAction(view);
      if (action !== null) this.client.act(action);
    } else if (this.#readyHand !== view.handNo) {
      this.#readyHand = view.handNo;
      this.client.ready();
    }
  }
}

const over = (s: ClientState): boolean => s.room?.phase === "over";

async function seatedPair(t: TestContext): Promise<{ readonly url: string; readonly ann: Phone; readonly bo: Phone }> {
  const { url } = await live(t);
  const ann = new Phone(t, url);
  const bo = new Phone(t, url);
  assert.equal(ann.client.create("Ann", "t42", DEFAULT_OPTIONS), true, "create waits for the connection");
  const { seating } = await ann.until((s) => s.seating !== null, "Ann's seat");
  if (seating === null) throw new Error("no seat");
  bo.client.join(seating.code, "Bo");
  await bo.until((s) => s.seating !== null, "Bo's seat");
  await ann.until((s) => s.room?.seats[1]?.kind === "human", "Bo in the room");
  return { url, ann, bo };
}

test("two people and two bots play a game to its end while one connection is cut and remade", async (t: TestContext) => {
  const { ann, bo } = await seatedPair(t);
  assert.equal(ann.client.start(), true);
  for (let cut = 1; cut <= 3; cut++) {
    const at = (bo.client.state.next ?? 0) + 15;
    await bo.until((s) => (s.next ?? 0) >= at || over(s), `event ${at}`);
    if (over(bo.client.state)) break;
    bo.client.wake();
  }
  const [a, b] = await Promise.all([ann.until(over, "Ann's game end"), bo.until(over, "Bo's game end")]);
  assert.equal(b.next, a.next, "both hold every event");
  assert.deepEqual(b.view?.tricks, a.view?.tricks);
  assert.equal(bo.resets, 0, "the first deal carried on, and each new connection carried on from Bo's last event");
  assert.equal(ann.resets, 0);
  assert.equal(bo.client.state.problem, null);
});

test("a reloaded page resumes the remembered seat from the view and plays on to the end", async (t: TestContext) => {
  const { url, ann, bo } = await seatedPair(t);
  ann.client.start();
  await bo.until((s) => (s.next ?? 0) >= 20, "a few events");
  bo.client.stop();
  const reloaded = new Phone(t, url, bo.memory);
  const first = await reloaded.until((s) => s.view !== null, "the view after reload");
  assert.deepEqual(first.seating, bo.client.state.seating);
  const [a, b] = await Promise.all([ann.until(over, "Ann's game end"), reloaded.until(over, "the reloaded game end")]);
  assert.equal(b.next, a.next);
  assert.equal(reloaded.resets, 1, "the reloaded page started from the view once");
});
