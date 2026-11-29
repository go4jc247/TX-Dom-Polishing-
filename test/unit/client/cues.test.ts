// The sound cues through real games, frame by frame as the page draws them: a deal shuffles as it leaves the pile, a
// played tile clicks as it lands, a trick's tiles click as each drops into the trick history and it is collected as the\n// last lands, and the game's end plays
// the song for the seat's team; each cue's time is its move's delay plus its length, after the steps before it,
// divided by the speed. Catch-up is silent, reduced motion plays at once, and a run cut short takes back what isn't due.

import assert from "node:assert/strict";
import { test } from "node:test";
import { teamOf } from "../../../src/engine/seats.ts";
import type { GameEvent } from "../../../src/engine/t42/state.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { Cue } from "../../../src/client/ui/cues.ts";
import { cuesFor, cueTimes, DUE_MS, takeBack } from "../../../src/client/ui/cues.ts";
import { layout } from "../../../src/client/ui/layout.ts";
import { LAND_GAP_MS } from "../../../src/client/ui/routes.ts";
import { plan } from "../../../src/client/ui/plan.ts";
import type { Table } from "../../../src/client/ui/table.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import type { Cast, Step } from "../../../src/client/ui/stage.ts";
import { cast, stepMs, transition } from "../../../src/client/ui/stage.ts";
import { randomGame } from "./games.ts";

const CUE_GAMES = 6;
const G = layout(390, 844, { top: 47, right: 0, bottom: 34, left: 0 });

interface Frame {
  readonly event: GameEvent | null;
  readonly table: Table;
  readonly cast: Cast;
  readonly steps: readonly Step[];
  readonly cues: readonly Cue[];
}

/** Every frame seat `seat` draws through a few games, with its moves and cues. */
function frames(seat: 0 | 1 | 2 | 3): Frame[] {
  const out: Frame[] = [];
  for (let n = 1; n <= CUE_GAMES; n += 1) {
    let drawn: Cast | null = null;
    for (const move of randomGame(n)) {
      drawn ??= cast(fromView(view(move.before, seat)), G);
      const change = { kind: "events", first: 0, events: move.events } as const;
      for (const f of plan(view(move.before, seat), change, view(move.after, seat))) {
        const next = transition(drawn, f.table, G);
        const cues = cuesFor(f.event, f.table, next.cast, next.steps);
        out.push({ event: f.event, table: f.table, cast: next.cast, steps: next.steps, cues });
        drawn = next.cast;
      }
    }
  }
  return out;
}

const ALL = frames(1);

/** The frame's one cue's time at `speed`. */
function timeOf(f: Frame, speed: number): number {
  const [timed] = cueTimes(f.steps, f.cues, speed, false);
  if (timed === undefined) throw new Error("the frame has no cue");
  return timed.ms;
}

function close(a: number, b: number, label: string): void {
  assert.ok(Math.abs(a - b) < 1e-9, `${label}: ${a} is not ${b}`);
}

test("a tile played clicks as it lands: its move's delay plus its length, at the speed", () => {
  let n = 0;
  for (const f of ALL) {
    if (f.event?.type !== "played") continue;
    const id = f.cast.ids.get(f.event.tile);
    assert.deepEqual(f.cues, [{ sound: "landed", step: 0, ids: [id], at: "land" }]);
    const move = f.steps[0]?.[id ?? -1];
    if (move === undefined) throw new Error("no move for the played tile");
    assert.ok(move.ms > 0, "a played tile moves");
    for (const speed of [1, 1.25, 2, 4]) {
      close(timeOf(f, speed), (move.delay + move.ms) / speed, `speed ${speed}`);
    }
    n += 1;
  }
  assert.ok(n > 50, `only ${n} plays`);
});

test("a trick taken clicks as each tile drops into the history, and is collected as the last of them lands", () => {
  let n = 0;
  for (const f of ALL) {
    if (f.event?.type !== "trickWon") continue;
    const tiles = f.table.tricks.at(-1)?.plays.map((p) => p.tile) ?? [];
    const ids = tiles.flatMap((t) => f.cast.ids.get(t) ?? []);
    const clicks = ids.map((id) => ({ sound: "landed", step: 0, ids: [id], at: "land" }));
    assert.deepEqual(f.cues, [{ sound: "collect", step: 0, ids, at: "gathered" }, ...clicks]);
    const ends = ids.map((id) => {
      const m = f.steps[0]?.[id];
      return m === undefined ? -1 : m.delay + m.ms;
    });
    const times = cueTimes(f.steps, f.cues, 2, false).map((t) => t.ms);
    close(times[0] ?? -1, Math.max(...ends) / 2, "collect");
    ends.forEach((end, i) => close(times[i + 1] ?? -1, end / 2, `tile ${i} lands`));
    const landings = [...ends].sort((a, b) => a - b);
    landings.slice(1).forEach((end, i) => close(end - (landings[i] ?? 0), LAND_GAP_MS, "landings apart"));
    n += 1;
  }
  assert.ok(n > 20, `only ${n} tricks`);
});

test("a deal shuffles as its tiles leave the pile: after the gather, as the first dealt tile moves", () => {
  let n = 0;
  for (const f of ALL) {
    if (f.event?.type !== "dealt") continue;
    const [gather, deal] = f.steps;
    if (gather === undefined || deal === undefined) throw new Error("a deal has two steps");
    assert.equal(f.cues.length, 1);
    assert.equal(f.cues[0]?.sound, "shuffle");
    const first = Math.min(...deal.filter((m) => m.ms > 0).map((m) => m.delay));
    assert.equal(first, 0, "the first tile leaves at once");
    close(timeOf(f, 1), stepMs(gather) + first, "shuffle");
    close(timeOf(f, 1.2), (stepMs(gather) + first) / 1.2, "shuffle at 1.2");
    n += 1;
  }
  assert.ok(n > 5, `only ${n} deals`);
});

test("the game's end plays the win song for the seat's team and the lose song for the other", () => {
  for (const seat of [0, 1] as const) {
    const ends = frames(seat).filter((f) => f.event?.type === "gameEnded");
    assert.ok(ends.length > 0);
    for (const f of ends) {
      if (f.event?.type !== "gameEnded") continue;
      const sound = f.event.winner === teamOf(seat) ? "win" : "lose";
      assert.deepEqual(
        f.cues.map((c) => c.sound),
        [sound],
      );
      assert.equal(timeOf(f, 1), 0);
    }
  }
});

test("no other frame makes a sound", () => {
  const sounding = new Set(["dealt", "played", "trickWon", "gameEnded"]);
  for (const f of ALL) if (!sounding.has(f.event?.type ?? "view")) assert.deepEqual(f.cues, []);
});

test("with reduced motion every cue plays at once, at any speed", () => {
  const f = ALL.find((x) => x.event?.type === "played");
  if (f === undefined) throw new Error("no play");
  assert.deepEqual(cueTimes(f.steps, f.cues, 1, true), [{ sound: "landed", ms: 0 }]);
  assert.deepEqual(cueTimes(f.steps, f.cues, 2, true), [{ sound: "landed", ms: 0 }]);
});

test("taking back a run's cues cancels those due later than a frame from now, and keeps the rest", () => {
  const cancelled: number[] = [];
  const booked = [0.5, 1 + DUE_MS / 2000, 1 + (2 * DUE_MS) / 1000, 3].map((at) => ({
    at,
    cancel: () => cancelled.push(at),
  }));
  assert.equal(takeBack(booked, 1), 2);
  assert.deepEqual(cancelled, [1 + (2 * DUE_MS) / 1000, 3]);
});
