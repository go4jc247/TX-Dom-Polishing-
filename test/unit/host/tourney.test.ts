// The bot tournament's player on its thread (R-099): plays the mini game it is sent and answers with the result, holds
// still while paused, and on Light rests after each move.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { TourneyReply } from "../../../src/host/tourney.ts";
import { TourneyPlayer } from "../../../src/host/tourney.ts";
import { CHARACTERS } from "../../../src/engine/ai/characters.ts";

const at = (id: string): number => CHARACTERS.findIndex((c) => c.id === id);
const job = { game: "tn51" as const, i: 1, who: [at("bo"), at("gigi")] };
const tick = (): Promise<void> => new Promise((done) => setImmediate(done));

test("it plays the mini game it is sent and answers with the result; paused, it waits", async () => {
  const replies: TourneyReply[] = [];
  const rests: number[] = [];
  let clock = 0;
  const player = new TourneyPlayer((r) => replies.push(r), {
    now: () => (clock += 3),
    rest: async (ms) => {
      rests.push(ms);
      await tick();
    },
  });
  player.hear({ t: "pause" });
  player.hear({ t: "job", job });
  for (let k = 0; k < 20; k++) await tick();
  assert.equal(replies.length, 0, "nothing while paused");
  player.hear({ t: "light", on: true });
  player.hear({ t: "resume" });
  for (let k = 0; k < 5000 && replies.length === 0; k++) await tick();
  const [reply] = replies;
  assert.equal(reply?.t, "done");
  if (reply?.t === "done") assert.equal(reply.result.kind, "pair");
  assert.ok(rests.length > 10 && rests.every((ms) => ms === 3), "Light rests as long as each move took");
});
