// The frame queue on a fake clock: each frame stays for its own time or its moves' time, whichever is longer; only
// the last frame waiting may be acted on; a backlog plays faster, up to a limit; and skipping shows the last frame.

import assert from "node:assert/strict";
import { test } from "node:test";
import { view } from "../../../src/engine/t42/view.ts";
import type { Later } from "../../../src/client/net/transport.ts";
import type { Frame } from "../../../src/client/ui/plan.ts";
import type { Screen } from "../../../src/client/ui/playback.ts";
import { CATCH_UP_MS, MAX_SPEED, Playback } from "../../../src/client/ui/playback.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { opening } from "./games.ts";

const TABLE = fromView(view(opening(1).state, 0));

function frame(ms: number): Frame {
  return { table: TABLE, event: null, ms };
}

interface Shown {
  readonly ms: number;
  readonly speed: number;
  readonly latest: boolean;
  readonly quiet: boolean;
}

/** A clock that only moves when told, and a screen that records what it was shown. */
function rig(moving = 0): {
  playback: Playback;
  shown: Shown[];
  waits: number[];
  outdated: { count: number };
  tick: () => void;
} {
  const pending: { ms: number; run: () => void; cancelled: boolean }[] = [];
  const later: Later = (ms, run) => {
    const timer = { ms, run, cancelled: false };
    pending.push(timer);
    return () => {
      timer.cancelled = true;
    };
  };
  const shown: Shown[] = [];
  const outdated = { count: 0 };
  const screen: Screen = {
    show: (f, speed, latest, quiet) => {
      shown.push({ ms: f.ms, speed, latest, quiet });
      return moving;
    },
    outdated: () => {
      outdated.count += 1;
    },
  };
  const waits: number[] = [];
  const tick = (): void => {
    const timer = pending.shift();
    if (timer === undefined) throw new Error("nothing waiting");
    if (timer.cancelled) return;
    waits.push(timer.ms);
    timer.run();
  };
  return { playback: new Playback(screen, later), shown, waits, outdated, tick };
}

test("frames show one at a time, each for its own time, and only the last may be acted on", () => {
  const { playback, shown, waits, tick } = rig();
  playback.push([frame(300), frame(500)]);
  assert.deepEqual(shown, [{ ms: 300, speed: 1, latest: false, quiet: false }]);
  tick();
  assert.deepEqual(shown.at(-1), { ms: 500, speed: 1, latest: true, quiet: false });
  tick();
  assert.deepEqual(waits, [300, 500]);
  assert.ok(playback.idle);
});

test("a frame stays until its moves end when they take longer", () => {
  const { playback, waits, tick } = rig(400);
  playback.push([frame(0), frame(900)]);
  tick();
  tick();
  assert.deepEqual(waits, [400, 900]);
});

test("frames pushed while one shows wait for it, and the one showing stops being the latest", () => {
  const { playback, shown, outdated, tick } = rig();
  playback.push([]);
  assert.equal(shown.length, 0, "an empty push shows nothing");
  assert.ok(playback.idle);
  playback.push([frame(300)]);
  assert.equal(shown[0]?.latest, true, "the first frame was the latest when shown");
  assert.equal(outdated.count, 0);
  playback.push([frame(200)]);
  playback.push([frame(100)]);
  playback.push([]);
  assert.equal(shown.length, 1);
  assert.equal(outdated.count, 1, "told once that the frame showing is no longer the latest");
  tick();
  assert.deepEqual(shown.at(-1), { ms: 200, speed: 1, latest: false, quiet: false });
  tick();
  assert.deepEqual(shown.at(-1), { ms: 100, speed: 1, latest: true, quiet: false });
  assert.equal(outdated.count, 1);
});

test("a backlog plays faster, up to a limit", () => {
  const { playback, shown, waits, tick } = rig();
  playback.push([frame(CATCH_UP_MS), frame(CATCH_UP_MS)]);
  assert.equal(shown[0]?.speed, 2);
  assert.equal(shown.length, 1);
  tick();
  assert.equal(shown[1]?.speed, 1);
  assert.deepEqual(waits, [CATCH_UP_MS / 2]);

  const flood = rig();
  flood.playback.push(Array.from({ length: 20 }, () => frame(CATCH_UP_MS)));
  assert.equal(flood.shown[0]?.speed, MAX_SPEED);
});

test("skipping shows the last frame waiting at once, and drops the rest", () => {
  const { playback, shown, waits, tick } = rig();
  playback.push([frame(300), frame(400), frame(700)]);
  playback.skip();
  assert.deepEqual(shown.at(-1), { ms: 700, speed: 1, latest: true, quiet: false });
  tick(); // the first frame's wait, cancelled
  tick();
  assert.deepEqual(waits, [700]);
  assert.ok(playback.idle);
  playback.skip();
  assert.equal(shown.length, 2, "nothing waiting, nothing shown");
});

test("clearing drops what waits and shows nothing more, so a mode that left the screen stops drawing on it", () => {
  const { playback, shown, tick } = rig();
  playback.push([frame(300), frame(400), frame(700)]);
  playback.clear();
  tick(); // the first frame's wait, cancelled
  assert.equal(shown.length, 1);
  assert.ok(playback.idle);
  playback.skip();
  assert.equal(shown.length, 1, "nothing left to skip to");
  playback.push([frame(500)]);
  assert.deepEqual(shown.at(-1), { ms: 500, speed: 1, latest: true, quiet: false });
});

test("a faster game speed plays every frame at that pace, and a bigger backlog still plays faster", () => {
  const { playback, shown, waits, tick } = rig();
  playback.pace = 2;
  playback.push([frame(400), frame(600)]);
  tick();
  tick();
  assert.deepEqual(
    shown.map((s) => s.speed),
    [2, 2],
  );
  assert.deepEqual(waits, [200, 300]);
  playback.push(Array.from({ length: 20 }, () => frame(CATCH_UP_MS)));
  assert.equal(shown.at(-1)?.speed, MAX_SPEED);
  playback.pace = 99;
  playback.skip();
  assert.equal(shown.at(-1)?.speed, MAX_SPEED, "the pace is held to the limit");
});

test("only catching up is quiet: frames at the game speed, Fast included, keep their sounds", () => {
  const normal = rig();
  normal.playback.push([frame(CATCH_UP_MS), frame(CATCH_UP_MS)]);
  normal.tick();
  assert.deepEqual(
    normal.shown.map((s) => [s.speed, s.quiet]),
    [
      [2, true],
      [1, false],
    ],
  );
  const fast = rig();
  fast.playback.pace = 2;
  fast.playback.push([frame(400)]);
  assert.deepEqual(fast.shown.at(-1), { ms: 400, speed: 2, latest: true, quiet: false });
  fast.playback.push(Array.from({ length: 20 }, () => frame(CATCH_UP_MS)));
  fast.tick();
  assert.deepEqual([fast.shown.at(-1)?.speed, fast.shown.at(-1)?.quiet], [MAX_SPEED, true]);
});
