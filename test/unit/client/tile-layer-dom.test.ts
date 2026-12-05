// The tile layer on a fake page, through every frame of a real game: each run's keyframes are valid and end where
// the element's style leaves it, a face swap plays on the run's clock, a moving element lies above the still ones
// until it arrives, a run that cuts in stops the one before, and reduced motion draws everything at once. A run's
// sound cues are booked once its animations start, at their times on the clock, and a run cut short takes back those
// not yet due.

import assert from "node:assert/strict";
import { test } from "node:test";
import { view } from "../../../src/engine/t42/view.ts";
import type { Cue, CueSound, Scheduler } from "../../../src/client/ui/cues.ts";
import { cuesFor, cueTimes } from "../../../src/client/ui/cues.ts";
import { plan } from "../../../src/client/ui/plan.ts";
import { FAST_PACE } from "../../../src/client/ui/settings.ts";
import type { Cast, Pose, Step } from "../../../src/client/ui/stage.ts";
import { cast, transition } from "../../../src/client/ui/stage.ts";
import { placeAt, placeOf, restTransform, TileLayer, track, transform } from "../../../src/client/ui/tile-layer.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { opening, randomGame } from "./games.ts";
import { PHONE as G, TILES } from "./phone.ts";

class FakeAnimation {
  currentTime: number | null = 0;
  cancelled = false;
  readonly finished: Promise<void>;
  /** As in a browser: settles once the animation has started on a frame, or is rejected if cancelled before. */
  readonly ready: Promise<FakeAnimation>;
  readonly frames: readonly Keyframe[];
  readonly ms: number;
  #done: () => void = () => undefined;
  #stopped: (e: Error) => void = () => undefined;
  #started: () => void = () => undefined;
  #unstarted: (e: Error) => void = () => undefined;

  constructor(frames: readonly Keyframe[], ms: number) {
    this.frames = frames;
    this.ms = ms;
    this.finished = new Promise((resolve, reject) => {
      this.#done = resolve;
      this.#stopped = reject;
    });
    this.ready = new Promise((resolve, reject) => {
      this.#started = () => resolve(this);
      this.#unstarted = reject;
    });
    // As in a browser: a cancelled animation's promises are rejected, but marked handled.
    this.finished.catch(() => undefined);
    this.ready.catch(() => undefined);
  }

  /** The browser starts it on a frame; `elapsed` milliseconds of it have run when its ready promise settles. */
  start(elapsed: number): void {
    this.currentTime = elapsed;
    this.#started();
  }

  finish(): void {
    if (this.cancelled) return;
    this.currentTime = this.ms;
    this.#done();
  }

  cancel(): void {
    this.cancelled = true;
    this.currentTime = null;
    this.#stopped(new Error("cancelled"));
    this.#unstarted(new Error("cancelled"));
  }
}

/** A clock that books sounds into a list, moved on by hand. */
class FakeClock implements Scheduler {
  time = 10;
  readonly booked: { sound: CueSound; at: number; cancelled: boolean }[] = [];

  now(): number {
    return this.time;
  }

  book(sound: CueSound, at: number): () => void {
    const entry = { sound, at, cancelled: false };
    this.booked.push(entry);
    return () => {
      entry.cancelled = true;
    };
  }
}

class FakeElement {
  className = "";
  innerHTML = "";
  readonly style: Record<string, string> = {};
  readonly children: FakeElement[] = [];
  readonly anims: FakeAnimation[] = [];
  readonly classes = new Set<string>();
  readonly classList = {
    toggle: (name: string, on: boolean): void => {
      if (on) this.classes.add(name);
      else this.classes.delete(name);
    },
  };
  readonly ownerDocument = { createElement: (): FakeElement => new FakeElement() };
  parent: FakeElement | null = null;

  append(...els: FakeElement[]): void {
    for (const child of els) child.parent = this;
    this.children.push(...els);
  }

  remove(): void {
    const at = this.parent?.children.indexOf(this) ?? -1;
    if (at >= 0) this.parent?.children.splice(at, 1);
    this.parent = null;
  }

  animate(frames: Keyframe[], ms: number): FakeAnimation {
    const a = new FakeAnimation(frames, ms);
    this.anims.push(a);
    return a;
  }
}

interface Page {
  readonly layer: TileLayer;
  readonly tiles: readonly FakeElement[];
  readonly clock: FakeClock;
}

function page(): Page {
  const root = new FakeElement();
  const clock = new FakeClock();
  const layer = new TileLayer(root as unknown as HTMLElement, clock);
  assert.equal(root.children.length, 0, "no elements before the first cast");
  return { layer, tiles: root.children, clock };
}

function layersOf(tile: FakeElement): readonly FakeElement[] {
  return tile.children[0]?.children ?? [];
}

/** Every animation the tile and its front layers have had. */
function animsOf(tile: FakeElement): FakeAnimation[] {
  return [...tile.anims, ...layersOf(tile).flatMap((l) => l.anims)];
}

interface Change {
  readonly steps: readonly Step[];
  readonly cast: Cast;
  readonly cues: readonly Cue[];
}

/** Each transition seat 0 draws through one game, in order, with its sound cues. */
function changes(): Change[] {
  const out: Change[] = [];
  let drawn: Cast | null = null;
  for (const move of randomGame(1)) {
    drawn ??= cast(fromView(view(move.before, 0)), G);
    for (const frame of plan(
      view(move.before, 0),
      { kind: "events", first: 0, events: move.events },
      view(move.after, 0),
    )) {
      const next = transition(drawn, frame.table, G);
      out.push({ ...next, cues: cuesFor(frame.event, frame.table, next.cast, next.steps) });
      drawn = next.cast;
    }
  }
  return out;
}

/** The first change whose cues include `sound`. */
/** The first change that takes a trick: a click for each of its tiles as it drops into the trick history (R-037). */
function trickTaken(): Change {
  const found = changes().find((c) => c.cues.length > 1 && c.cues.every((q) => q.sound === "landed"));
  if (found === undefined) throw new Error("no trick taken in the game");
  return found;
}

function withCue(sound: CueSound): Change {
  const found = changes().find((c) => c.cues.some((q) => q.sound === sound));
  if (found === undefined) throw new Error(`no ${sound} cue in the game`);
  return found;
}

/** Starts every animation not yet started, as the browser does on its next frame, `elapsed` ms in. */
function startAll(tiles: readonly FakeElement[], elapsed: number): Promise<void> {
  for (const a of tiles.flatMap(animsOf)) if (!a.cancelled) a.start(elapsed);
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function checkMotion(a: FakeAnimation, tile: FakeElement, ran: number, label: string): void {
  const offsets = a.frames.map((f) => f.offset);
  offsets.forEach((o, i) => {
    if (typeof o !== "number" || o < 0 || o > 1) throw new Error(`${label}: offset ${String(o)}`);
    assert.ok(i === 0 || o >= (offsets[i - 1] ?? 0), `${label}: offsets go back`);
  });
  assert.equal(offsets[0], 0, label);
  assert.equal(offsets.at(-1), 1, label);
  assert.equal(a.frames.at(-1)?.transform, tile.style.transform, `${label}: ends away from its style`);
  assert.ok(a.ms > 0 && a.ms <= ran + 1e-9, `${label}: lasts ${a.ms}, the run ${ran}`);
}

function checkSwap(swap: readonly FakeAnimation[], tile: FakeElement, motion: FakeAnimation, label: string): void {
  assert.equal(swap.length, 2, label);
  const at = swap.map((a) => a.frames[1]?.offset);
  assert.equal(at[0], at[1], `${label}: the layers trade at one moment`);
  for (const a of swap) assert.equal(a.ms, motion.ms, `${label}: the swap runs on the move's clock`);
  const shown = layersOf(tile).find((l) => l.style.opacity === "1");
  assert.equal(shown?.anims.at(-1)?.frames.at(-1)?.opacity, 1, `${label}: the layer left in view ends opaque`);
}

/**
 * An element at rest is flat (R-034): a 2D transform with no perspective or turn over, and the class that hides the
 * side it doesn't lie on. A moving one is in 3D, at the transform its animation ends on, so it can turn over.
 */
function checkFlat(tile: FakeElement, pose: Pose, still: boolean, label: string): void {
  const style = tile.style.transform ?? "";
  assert.equal(tile.classes.has("rest"), still, `${label}: rest exactly when still`);
  assert.equal(style, still ? restTransform(placeOf(pose)) : transform(placeOf(pose)), label);
  if (still) assert.doesNotMatch(style, /perspective|rotateY|3d/, `${label}: drawn in 3D at rest`);
}

/** Checks one element after a run started; says whether its face swaps. */
function checkTile(
  tile: FakeElement,
  pose: Pose,
  old: ReadonlySet<FakeAnimation>,
  ran: number,
  label: string,
): boolean {
  assert.equal(tile.classes.has("glow"), pose.glow, label);
  const fresh = animsOf(tile).filter((a) => !old.has(a));
  const motion = tile.anims.find((a) => fresh.includes(a));
  checkFlat(tile, pose, motion === undefined, label);
  if (motion !== undefined) {
    checkMotion(motion, tile, ran, label);
    assert.equal(tile.style.zIndex, String(TILES + pose.z), `${label}: moving, lies above the still tiles`);
  }
  const swap = fresh.filter((a) => a !== motion);
  if (swap.length === 0) return false;
  if (motion === undefined) throw new Error(`${label}: a face swaps on a tile that does not move`);
  checkSwap(swap, tile, motion, label);
  return true;
}

test("every run in a game: keyframes valid, ends where the style says, face swaps on the run's clock", async () => {
  const { layer, tiles } = page();
  const list = changes();
  const first = list[0];
  if (first === undefined) throw new Error("no frames");
  layer.place(first.cast);
  let swaps = 0;
  for (const [i, { steps, cast: now }] of list.entries()) {
    const before = tiles.map((t) => new Set(animsOf(t)));
    const ran = layer.run(steps, 2, false, []);
    now.poses.forEach((pose, id) => {
      const tile = tiles[id];
      if (tile === undefined) throw new Error(`no element ${id}`);
      if (checkTile(tile, pose, before[id] ?? new Set(), ran, `frame ${i}, element ${id}`)) swaps += 1;
    });
    for (const a of tiles.flatMap(animsOf)) a.finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    now.poses.forEach((pose, id) => {
      assert.equal(tiles[id]?.style.zIndex, String(pose.z), `frame ${i}, element ${id}: laid at its place`);
      const tile = tiles[id] ?? assert.fail(`no element ${id}`);
      const down = tile.classes.has("down");
      assert.equal(down, pose.face === null, `frame ${i}, element ${id}: front hidden exactly when face down at rest`);
      checkFlat(tile, pose, true, `frame ${i}, element ${id}, arrived`);
    });
  }
  assert.ok(swaps > 0, "no deal swapped a face");
});

/** A page with the game's first frame placed, and the first deal (a two-step change) still to run. */
function beforeDeal(): Page & { readonly first: Change; readonly deal: Change } {
  const drawn = page();
  const list = changes();
  const deal = list.find(({ steps }) => steps.length === 2);
  const first = list[0];
  if (deal === undefined || first === undefined) throw new Error("no deal");
  drawn.layer.place(first.cast);
  return { ...drawn, first, deal };
}

test("a run that cuts in stops the one before and starts from where the element is drawn", () => {
  const { layer, tiles, deal } = beforeDeal();
  layer.run(deal.steps, 1, false, []);
  const running = tiles.flatMap((t) => animsOf(t));
  assert.ok(running.length > 0);
  for (const tile of tiles) {
    const a = tile.anims.at(-1);
    if (a !== undefined) a.currentTime = a.ms / 2;
  }
  const mid = tiles.map((t) => t.anims.at(-1)?.frames);
  layer.run(deal.steps, 1, false, []);
  assert.ok(
    running.every((a) => a.cancelled),
    "every animation of the run cut short was stopped",
  );
  tiles.forEach((tile, id) => {
    const start = tile.anims.at(-1)?.frames[0]?.transform;
    const was = mid[id]?.[0]?.transform;
    if (start !== undefined && was !== undefined) assert.notEqual(start, was, `element ${id} went back to its start`);
  });
});

test("with reduced motion everything is drawn at once where the last step leaves it", () => {
  const { layer, tiles } = page();
  const deal = changes().find(({ steps }) => steps.length === 2);
  if (deal === undefined) throw new Error("no deal");
  assert.equal(layer.run(deal.steps, 1, true, []), 0);
  assert.equal(tiles.flatMap((t) => animsOf(t)).length, 0);
  deal.cast.poses.forEach((pose, id) => {
    const tile = tiles[id] ?? assert.fail(`no element ${id}`);
    checkFlat(tile, pose, true, `element ${id}`);
    assert.equal(tile.style.zIndex, String(pose.z));
  });
});

test("tiles at rest are drawn flat, never on a 3D layer (R-034): placed, arrived, or cut short and placed", () => {
  const { layer, tiles, first, deal } = beforeDeal();
  first.cast.poses.forEach((pose, id) => checkFlat(tiles[id] ?? assert.fail(), pose, true, `placed ${id}`));
  layer.run(deal.steps, 1, false, []);
  const moving = tiles.filter((t) => t.anims.some((a) => !a.cancelled));
  assert.ok(moving.length > 0, "the deal moves tiles");
  for (const tile of moving) assert.match(tile.style.transform ?? "", /perspective\(600px\) rotateY/, "moving in 3D");
  layer.place(deal.cast);
  deal.cast.poses.forEach((pose, id) => checkFlat(tiles[id] ?? assert.fail(), pose, true, `cut short ${id}`));
});

/** The time into its run at which element `id`'s animation reaches its end place: where its tile lands. */
function landsAt(tile: FakeElement): number {
  const a = tile.anims.at(-1);
  if (a === undefined) throw new Error("the tile does not move");
  const end = a.frames.at(-1)?.transform;
  const offset = a.frames.find((f) => f.transform === end)?.offset;
  if (typeof offset !== "number") throw new Error("no end keyframe");
  return offset * a.ms;
}

test("a run's cues are booked once its animations start, each at its first tile's landing on the clock", async () => {
  const { layer, tiles, clock } = page();
  const list = changes();
  const runs = [1, FAST_PACE].flatMap((speed) =>
    [withCue("landed"), trickTaken()].map((change) => ({ change, speed })),
  );
  for (const { change, speed } of runs) {
    const sound = change.cues.length > 1 ? "trick" : "play";
    layer.place(list[0]?.cast ?? change.cast);
    layer.run(change.steps, speed, false, change.cues);
    assert.equal(clock.booked.length, 0, `${sound}: nothing is booked before the animations start`);
    await startAll(tiles, 5);
    const times = cueTimes(change.steps, change.cues, speed, false);
    const booked = clock.booked.splice(0);
    assert.ok(booked.length > 0, `${sound}: booked`);
    assert.deepEqual(
      booked.map((b) => b.sound),
      times.map((t) => t.sound),
    );
    change.cues.forEach((cue, i) => {
      const timed = times[i];
      const at = booked[i]?.at;
      if (timed === undefined || at === undefined) throw new Error(`${sound}: not booked`);
      assert.ok(Math.abs(at - (clock.time + (timed.ms - 5) / 1000)) < 1e-9, `${cue.sound}: booked at its time`);
      const lands = Math.min(...cue.ids.map((id) => landsAt(tiles[id] ?? new FakeElement())));
      const label = `${cue.sound} at speed ${speed}`;
      assert.ok(Math.abs(lands - timed.ms) < 1e-6, `${label}: plays at ${timed.ms}, its first tile lands at ${lands}`);
    });
  }
});

test("a run cut short takes back its cues not yet due, and keeps one due within a frame", async () => {
  const { layer, tiles, clock } = page();
  const change = trickTaken();
  layer.run(change.steps, 1, false, change.cues);
  await startAll(tiles, 0);
  const [first] = clock.booked;
  if (first === undefined) throw new Error("not booked");
  clock.time = first.at - 0.2;
  layer.place(change.cast);
  assert.equal(first.cancelled, true, "a relayout or skip takes back a sound 200 ms away");

  layer.run(change.steps, 1, false, change.cues);
  await startAll(tiles, 0);
  const second = clock.booked.at(-1);
  if (second === undefined) throw new Error("not booked");
  clock.time = second.at - 0.005;
  layer.run(change.steps, 1, false, []);
  assert.equal(second.cancelled, false, "a sound 5 ms away has as good as happened");
});

test("a run cut short before its animations start books nothing", async () => {
  const { layer, tiles, clock } = page();
  const change = withCue("landed");
  layer.run(change.steps, 1, false, change.cues);
  layer.place(change.cast);
  await startAll(tiles, 0);
  assert.equal(clock.booked.length, 0);
});

test("with reduced motion the cues play at once; at a faster speed they are booked sooner", async () => {
  const { layer, tiles, clock } = page();
  const change = withCue("shuffle");
  layer.run(change.steps, 1, true, change.cues);
  assert.deepEqual(
    clock.booked.map((b) => [b.sound, b.at]),
    [["shuffle", clock.time]],
  );
  layer.run(change.steps, 2, false, change.cues);
  await startAll(tiles, 0);
  assert.equal(clock.booked.length, 2, "a faster run still makes its sounds");
});

test("the next frame cutting into a trick on its route settles each tile from where it is drawn on that route", () => {
  const { layer, tiles } = page();
  const list = changes();
  const i = list.findIndex((c) => c.cues.length > 1);
  const before = list[i - 1];
  const collect = list[i];
  const after = list[i + 1];
  const ids = collect?.cues.flatMap((q) => q.ids);
  if (before === undefined || collect === undefined || after === undefined || ids === undefined) {
    throw new Error("no trick taken");
  }
  layer.place(before.cast);
  layer.run(collect.steps, 1, false, []);
  const drawn = ids.map((id) => {
    const m = collect.steps[0]?.[id];
    const a = tiles[id]?.anims.at(-1);
    if (m?.route === undefined || a === undefined) throw new Error(`element ${id} is not on a route`);
    const through = a.frames.map((f) => f.transform);
    for (const w of m.route.via)
      assert.ok(through.includes(transform(placeOf(w.pose))), `element ${id} passes its waypoints`);
    a.currentTime = 250;
    return transform(placeAt(track(collect.steps, id, placeOf(m.from), ""), 250));
  });
  layer.run(after.steps, 1, false, []);
  ids.forEach((id, k) => {
    const frames = tiles[id]?.anims.at(-1)?.frames;
    assert.equal(frames?.[0]?.transform, drawn[k], `element ${id} starts where it was drawn`);
    const end = after.cast.poses[id];
    if (end === undefined) throw new Error(`no pose for element ${id}`);
    assert.equal(frames?.at(-1)?.transform, transform(placeOf(end)), `element ${id} ends in its cell`);
  });
});

test("the layer holds an element per tile of the set it is given: 28, then 36 or 22 for another game", () => {
  const { layer, tiles } = page();
  const first = cast(fromView(view(opening(1).state, 0)), G);
  layer.place(first);
  assert.equal(tiles.length, TILES);
  const pose = first.poses[0] ?? assert.fail("no pose");
  const castOf = (n: number): Cast => ({
    ids: new Map(),
    poses: Array.from({ length: n }, () => pose),
    areas: [],
    handNo: 0,
  });
  const kept = [...tiles];
  layer.place(castOf(36));
  assert.equal(tiles.length, 36, "Tennessee 51's double-seven set");
  assert.deepEqual(tiles.slice(0, TILES), kept, "the elements already made are kept");
  layer.place(castOf(22));
  assert.equal(tiles.length, 22, "Texas Moon's set");
  assert.ok(tiles.every((tile) => tile.parent !== null));
  layer.place(first);
  assert.equal(tiles.length, TILES);
});
