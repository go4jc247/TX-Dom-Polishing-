// The bot analysis page's replays (John, 2026-12-10): a study game played again move by move, and the baked-in games.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contractFrom,
  contractName,
  feedOf,
  replayMoon,
  replayTn51,
  specOf,
  specText,
} from "../../../src/study/replay.ts";
import { CASES } from "../../../src/study/replay-cases.ts";
import { lostDeals } from "../../../src/study/live.ts";
import { playDeep } from "../../../src/study/deep.ts";

const ending = (r: { frames: readonly { done: string | null }[] }): string | null | undefined => r.frames.at(-1)?.done;

test("a replay is the same every time, starts with the bid and ends made or set", () => {
  const a = replayTn51(2693, 5, 34, contractFrom("3"));
  assert.deepEqual(a, replayTn51(2693, 5, 34, contractFrom("3")));
  assert.equal(a.frames[0]?.note, "P1 bid 34 and names threes");
  assert.equal(a.frames[0]?.hands.length, 6);
  assert.ok(ending(a) === "made" || ending(a) === "set");
  assert.ok(a.frames.slice(0, -1).every((f) => f.done === null));
});

test("a Tennessee 51 replay of the bot's trump gives the study's result for that deal", () => {
  // Study game 7 of hand 40 at 34, played by the study and by the replay with the bot's trump.
  const study = playDeep(40, 7, 8);
  const replay = replayTn51(40, 7, 34, contractFrom(study.trump));
  assert.equal(ending(replay) === "made" ? 1 : 0, study.made[0]);
});

test("a Moon replay shows the widow, the bidder's move, then the play", () => {
  const m = replayMoon(15, 5, 4, 0);
  assert.ok(m.frames[0]?.note.startsWith("P1 bid 4 tricks. The widow is "));
  assert.notEqual(m.frames[0]?.widow, null);
  assert.equal(m.frames[1]?.note, "P1 keeps the hand: the widow goes back");
  assert.equal(m.seats, 3);
});

test("every baked-in game replays as listed: the bot's choice set, the better one made", () => {
  assert.ok(CASES.length >= 100);
  for (const c of CASES) {
    const play = (choice: string) =>
      c.game === "tn51"
        ? replayTn51(c.id, c.deal, c.level, contractFrom(choice))
        : replayMoon(c.id, c.deal, c.level, Number(choice));
    assert.equal(ending(play(c.bot)), "set", `${c.cat} hand ${c.id}: the bot's choice`);
    assert.equal(ending(play(c.better)), "made", `${c.cat} hand ${c.id}: the better choice`);
  }
});

test("every baked-in game ends as listed on the table too: every trick played, no lay-downs", () => {
  for (const c of CASES)
    for (const [choice, want] of [
      [c.bot, "set"],
      [c.better, "made"],
    ] as const) {
      const end = feedOf({ game: c.game, id: c.id, deal: c.deal, level: c.level, choice })
        .flatMap((s) => s.events)
        .find((e) => e.type === "handEnded");
      const made =
        end?.type === "handEnded" && ("outcome" in end.result ? end.result.outcome === "made" : end.result.made);
      assert.equal(made ? "made" : "set", want, `${c.cat} hand ${c.id}: ${choice}`);
    }
});

test("contracts read from the study's words and name themselves", () => {
  assert.equal(contractName(contractFrom("5")), "fives");
  assert.equal(contractName(contractFrom("noTrump")), "no-trump");
  assert.equal(contractName(contractFrom("doubles")), "doubles");
});

test("watching a game on the table: its address reads back, it starts with the deal, and ends as the study's replay", () => {
  const spec = { game: "tn51", id: 2693, deal: 5, level: 34, choice: "noTrump" } as const;
  assert.deepEqual(specOf(specText(spec)), spec);
  assert.equal(specOf("chess.1.2.3.x"), null);
  const feed = feedOf({ ...spec, choice: "3" });
  assert.equal(feed[0]?.events[0]?.type, "dealt");
  const ended = feed.flatMap((s) => s.events).find((e) => e.type === "handEnded");
  const simple = replayTn51(2693, 5, 34, contractFrom("3"));
  assert.ok(ended?.type === "handEnded" && "outcome" in ended.result);
  assert.equal(ended.result.outcome === "made" ? "made" : "set", simple.frames.at(-1)?.done);
});

test("the lost deals to replay: each deal's latest try, when it was set, newest first", () => {
  const spec = (deal: number) => ({ game: "tn51", id: 7951, deal, level: 37, choice: "6" }) as const;
  const play = (deal: number, made: boolean, at: string) => ({ spec: spec(deal), moves: [], made, at });
  const mine = [play(0, true, "a"), play(1, false, "b"), play(2, false, "c"), play(2, true, "d"), play(3, false, "e")];
  assert.deepEqual(
    lostDeals(mine).map((p) => p.spec.deal),
    [3, 1],
  );
});
