// The animation plan against real games: one frame per event, every frame where a move ends is that move's view (but
// for the legal moves, which only the last frame has), and the last frame is the view the host sent, legal moves and
// all. Batches that run across deals, from a seat that was away, check the dealt hand and the marks.

import assert from "node:assert/strict";
import { test } from "node:test";
import { SEATS } from "../../../src/engine/t42/table.ts";
import type { GameEvent, GameState } from "../../../src/engine/t42/state.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { Frame } from "../../../src/client/ui/plan.ts";
import { FULL_TRICK_MS, plan, SHOW_MS } from "../../../src/client/ui/plan.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import type { Move } from "./games.ts";
import { GAMES, opening, randomGame } from "./games.ts";

/** What a batch is made of: each move's events and the state after it. */
type Step = Pick<Move, "events" | "after">;

function expectedMs(frame: Frame, after: Frame | undefined): number {
  if (frame.event === null) return 0;
  return frame.event.type === "played" && after?.event?.type === "trickWon" ? FULL_TRICK_MS : SHOW_MS[frame.event.type];
}

/** The first frame shown: the last deal when the batch has more than one, else the first event. */
function shownFrom(events: readonly GameEvent[]): number {
  const lastDeal = events.findLastIndex((e) => e.type === "dealt");
  return events.findIndex((e) => e.type === "dealt") < lastDeal ? lastDeal : 0;
}

function assertBatch(before: GameState | null, steps: readonly Step[]): void {
  const events = steps.flatMap((s) => s.events);
  const final = steps.at(-1)?.after;
  if (final === undefined) throw new Error("an empty batch");
  const from = shownFrom(events);
  for (const seat of SEATS) {
    const frames = plan(before && view(before, seat), { kind: "events", first: 0, events }, view(final, seat));
    const label = `seat ${seat} after ${events.map((e) => e.type).join(",")}`;
    assert.deepEqual(
      frames.map((f) => f.event),
      events.slice(from),
      label,
    );
    frames.forEach((frame, i) => assert.equal(frame.ms, expectedMs(frame, frames[i + 1]), label));
    frames.slice(0, -1).forEach((frame) => assert.deepEqual(frame.table.legal, [], label));
    assert.deepEqual(frames.at(-1)?.table, fromView(view(final, seat)), label);
    let end = -from;
    for (const step of steps) {
      end += step.events.length;
      if (end < 1) continue;
      const truth = fromView(view(step.after, seat));
      assert.deepEqual({ ...frames[end - 1]?.table, legal: truth.legal }, truth, `${label}, at frame ${end - 1}`);
    }
  }
}

/** Game `n`'s moves, from its opening deal, up to the first trick taken after its `deals`-th deal (none if it ends). */
function untilTrickAfter(n: number, deals: number): Step[] | null {
  const open = opening(n);
  const steps: Step[] = [{ events: open.events, after: open.state }];
  let dealt = 1;
  for (const move of randomGame(n)) {
    steps.push(move);
    if (move.host) dealt += 1;
    if (dealt >= deals && move.events.some((e) => e.type === "trickWon")) return steps;
  }
  return null;
}

test("every move's frames step to its view, for every seat", () => {
  for (let n = 1; n <= GAMES; n += 1) {
    for (const move of randomGame(n)) assertBatch(move.before, [move]);
  }
});

test("a batch from the first deal of a game, with no view before it, shows the dealt hand", () => {
  const steps = untilTrickAfter(1, 1);
  if (steps === null) throw new Error("game 1 never took a trick");
  assertBatch(null, steps);
});

test("a batch across several deals is caught up to the last one, with the right marks", () => {
  let checked = 0;
  for (let n = 1; n <= GAMES; n += 1) {
    const steps = untilTrickAfter(n, 3);
    if (steps === null) continue;
    assertBatch(null, steps);
    assertBatch(steps[0]?.after ?? null, steps.slice(1));
    checked += 1;
  }
  assert.ok(checked > 10, `only ${checked} games had three deals`);
});

test("a batch from before a hand's end through the next deal and its first trick, with a view before it", () => {
  let checked = 0;
  for (let n = 1; n <= GAMES; n += 1) {
    const steps = untilTrickAfter(n, 2);
    if (steps === null) continue;
    const end = steps.findIndex((s) => s.after.phase === "handOver");
    assertBatch(steps[end - 1]?.after ?? null, steps.slice(end));
    checked += 1;
  }
  assert.ok(checked > 10, `only ${checked} games had two deals`);
});

test("the catch-up starts at the last deal, and a trick's last tile stays longer", () => {
  const steps = untilTrickAfter(4, 3);
  if (steps === null) throw new Error("game 4 has fewer than three deals");
  const events = steps.flatMap((s) => s.events);
  const final = steps.at(-1)?.after;
  if (final === undefined) throw new Error("an empty batch");
  const frames = plan(null, { kind: "events", first: 0, events }, view(final, 0));
  assert.equal(frames[0]?.event?.type, "dealt");
  assert.equal(frames[0]?.table.handNo, 3);
  const plays = frames.filter((f) => f.event?.type === "played").map((f) => f.ms);
  assert.deepEqual(plays, [350, 350, 350, 900]);
});

test("a reset, or an update with no events, shows the view as it is", () => {
  const { state } = opening(2);
  const table = fromView(view(state, 1));
  const still = [{ table, event: null, ms: 0 }];
  assert.deepEqual(plan(null, { kind: "reset" }, view(state, 1)), still);
  assert.deepEqual(plan(view(state, 1), { kind: "events", first: 4, events: [] }, view(state, 1)), still);
});
