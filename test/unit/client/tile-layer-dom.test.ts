// The tile layer on a fake page, through every frame of a real game: each run's keyframes are valid and end where
// the element's style leaves it, a face swap plays on the run's clock, a moving element lies above the still ones
// until it arrives, a run that cuts in stops the one before, and reduced motion draws everything at once.

import assert from "node:assert/strict";
import { test } from "node:test";
import { view } from "../../../src/engine/t42/view.ts";
import { layout } from "../../../src/client/ui/layout.ts";
import { plan } from "../../../src/client/ui/plan.ts";
import type { Cast, Pose, Step } from "../../../src/client/ui/stage.ts";
import { cast, TILES, transition } from "../../../src/client/ui/stage.ts";
import { placeOf, TileLayer, transform } from "../../../src/client/ui/tile-layer.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { randomGame } from "./games.ts";

const G = layout(390, 844, { top: 47, right: 0, bottom: 34, left: 0 });

class FakeAnimation {
  currentTime: number | null = 0;
  cancelled = false;
  readonly finished: Promise<void>;
  readonly frames: readonly Keyframe[];
  readonly ms: number;
  #done: () => void = () => undefined;
  #stopped: (e: Error) => void = () => undefined;

  constructor(frames: readonly Keyframe[], ms: number) {
    this.frames = frames;
    this.ms = ms;
    this.finished = new Promise((resolve, reject) => {
      this.#done = resolve;
      this.#stopped = reject;
    });
    // As in a browser: a cancelled animation's finished promise is rejected, but marked handled.
    this.finished.catch(() => undefined);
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

  append(...els: FakeElement[]): void {
    this.children.push(...els);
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
}

function page(): Page {
  const root = new FakeElement();
  const layer = new TileLayer(root as unknown as HTMLElement);
  assert.equal(root.children.length, TILES);
  return { layer, tiles: root.children };
}

function layersOf(tile: FakeElement): readonly FakeElement[] {
  return tile.children[0]?.children ?? [];
}

/** Every animation the tile and its front layers have had. */
function animsOf(tile: FakeElement): FakeAnimation[] {
  return [...tile.anims, ...layersOf(tile).flatMap((l) => l.anims)];
}

/** Each transition seat 0 draws through one game, in order. */
function changes(): { readonly steps: readonly Step[]; readonly cast: Cast }[] {
  const out: { steps: readonly Step[]; cast: Cast }[] = [];
  let drawn: Cast | null = null;
  for (const move of randomGame(1)) {
    drawn ??= cast(fromView(view(move.before, 0)), G);
    for (const frame of plan(
      view(move.before, 0),
      { kind: "events", first: 0, events: move.events },
      view(move.after, 0),
    )) {
      const next = transition(drawn, frame.table, G);
      out.push(next);
      drawn = next.cast;
    }
  }
  return out;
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

/** Checks one element after a run started; says whether its face swaps. */
function checkTile(
  tile: FakeElement,
  pose: Pose,
  old: ReadonlySet<FakeAnimation>,
  ran: number,
  label: string,
): boolean {
  assert.equal(tile.style.transform, transform(placeOf(pose)), label);
  assert.equal(tile.classes.has("glow"), pose.glow, label);
  const fresh = animsOf(tile).filter((a) => !old.has(a));
  const motion = tile.anims.find((a) => fresh.includes(a));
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
    const ran = layer.run(steps, 2, false);
    now.poses.forEach((pose, id) => {
      const tile = tiles[id];
      if (tile === undefined) throw new Error(`no element ${id}`);
      if (checkTile(tile, pose, before[id] ?? new Set(), ran, `frame ${i}, element ${id}`)) swaps += 1;
    });
    for (const a of tiles.flatMap(animsOf)) a.finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    now.poses.forEach((pose, id) => {
      assert.equal(tiles[id]?.style.zIndex, String(pose.z), `frame ${i}, element ${id}: laid at its place`);
      const down = tiles[id]?.classes.has("down");
      assert.equal(down, pose.face === null, `frame ${i}, element ${id}: front hidden exactly when face down at rest`);
    });
  }
  assert.ok(swaps > 0, "no deal swapped a face");
});

test("a run that cuts in stops the one before and starts from where the element is drawn", () => {
  const { layer, tiles } = page();
  const list = changes();
  const deal = list.find(({ steps }) => steps.length === 2);
  const first = list[0];
  if (deal === undefined || first === undefined) throw new Error("no deal");
  layer.place(first.cast);
  layer.run(deal.steps, 1, false);
  const running = tiles.flatMap((t) => animsOf(t));
  assert.ok(running.length > 0);
  for (const tile of tiles) {
    const a = tile.anims.at(-1);
    if (a !== undefined) a.currentTime = a.ms / 2;
  }
  const mid = tiles.map((t) => t.anims.at(-1)?.frames);
  layer.run(deal.steps, 1, false);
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
  assert.equal(layer.run(deal.steps, 1, true), 0);
  assert.equal(tiles.flatMap((t) => animsOf(t)).length, 0);
  deal.cast.poses.forEach((pose, id) => {
    assert.equal(tiles[id]?.style.transform, transform(placeOf(pose)));
    assert.equal(tiles[id]?.style.zIndex, String(pose.z));
  });
});
