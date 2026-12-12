// The HUD's motion on a fake page (R-063, R-064, R-065): a bid just made pops and wiggles and a pass buzzes, each
// answering how long it moves at the speed given, so the next frame waits for it; a bid already on the table, or a
// frame that doesn't move (caught up, or another event), moves nothing. The trump just named pops up and glides to its
// corner, its square alone wiggling; its caption (TRUMP, or a Low hand's) is hidden while it moves, then fades in.
// Reduced motion moves nothing. Which frames move at all is ui/hud.ts's motionOf.

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";
import type { GameEvent } from "../../../src/engine/games.ts";
import {
  ANNOUNCE_MS,
  BUZZ_MS,
  CAPTION_FADE_MS,
  HudView,
  LIFT_MS,
  STEP_MS,
} from "../../../src/client/screens/hud-view.ts";
import type { BidLabel, Hud, Mark } from "../../../src/client/ui/hud.ts";
import { motionOf } from "../../../src/client/ui/hud.ts";
import { PHONE } from "./phone.ts";

class FakeAnimation {
  cancelled = false;
  readonly frames: readonly Keyframe[];
  readonly ms: number;

  constructor(frames: readonly Keyframe[], ms: number) {
    this.frames = frames;
    this.ms = ms;
  }

  cancel(): void {
    this.cancelled = true;
  }
}

/** Just enough of an element for the HUD: classes, text, style, children and animations. */
class FakeElement {
  readonly classes = new Set<string>();
  textContent = "";
  innerHTML = "";
  readonly offsetWidth = 0;
  readonly offsetHeight = 0;
  readonly clientWidth = 0;
  readonly clientHeight = 0;
  readonly style: Record<string, unknown> = { setProperty: () => undefined };
  children: FakeElement[] = [];
  readonly anims: FakeAnimation[] = [];
  readonly classList = {
    add: (name: string): void => void this.classes.add(name),
    remove: (...names: string[]): void => names.forEach((name) => this.classes.delete(name)),
    contains: (name: string): boolean => this.classes.has(name),
    toggle: (name: string, on: boolean): void => void (on ? this.classes.add(name) : this.classes.delete(name)),
  };

  get className(): string {
    return [...this.classes].join(" ");
  }

  set className(names: string) {
    this.classes.clear();
    for (const name of names.split(" ").filter((n) => n !== "")) this.classes.add(name);
  }

  parent: FakeElement | null = null;

  append(...els: FakeElement[]): void {
    for (const child of els) child.parent = this;
    this.children.push(...els);
  }

  before(...els: FakeElement[]): void {
    const siblings = this.parent?.children ?? assert.fail("not on the page");
    for (const child of els) child.parent = this.parent;
    siblings.splice(siblings.indexOf(this), 0, ...els);
  }

  replaceChildren(...els: FakeElement[]): void {
    this.children = els;
  }

  remove(): void {
    if (this.parent !== null) this.parent.children = this.parent.children.filter((c) => c !== this);
  }

  querySelectorAll(): FakeElement[] {
    return [];
  }

  animate(frames: Keyframe[], ms: number): FakeAnimation {
    const a = new FakeAnimation(frames, ms);
    this.anims.push(a);
    return a;
  }

  getAnimations(options?: { subtree?: boolean }): FakeAnimation[] {
    const own = this.anims.filter((a) => !a.cancelled);
    if (options?.subtree !== true) return own;
    return [...own, ...this.children.flatMap((c) => c.getAnimations(options))];
  }

  /** The element and every one under it. */
  all(): FakeElement[] {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
}

interface Page {
  readonly view: HudView;
  /** The first element under the HUD with all these classes. */
  find(...classes: string[]): FakeElement;
}

/** A HUD on a fake page laid out for a phone's Texas 42 table; `reduced`: the player asked for less motion. */
function page(t: TestContext, reduced = false): Page {
  const g = globalThis as { document?: unknown; matchMedia?: unknown };
  g.document = { createElement: (): FakeElement => new FakeElement() };
  g.matchMedia = (): { matches: boolean } => ({ matches: reduced });
  t.after(() => {
    delete g.document;
    delete g.matchMedia;
  });
  const root = new FakeElement();
  const view = new HudView(root as unknown as HTMLElement);
  view.place(PHONE);
  const find = (...classes: string[]): FakeElement =>
    root.all().find((e) => classes.every((c) => e.classes.has(c))) ?? assert.fail(`no .${classes.join(".")}`);
  return { view, find };
}

const NO_BIDS: readonly (BidLabel | null)[] = [null, null, null, null];

/** A HUD with these bids in the four cutouts and this trump; nothing else. */
function hudOf(labels: readonly (BidLabel | null)[], trump: Mark | null = null): Hud {
  return { scores: [], tags: [], labels, trump, lead: null, note: null, widow: null, bid: null };
}

const bid = (text: string): BidLabel => ({ text, kind: "bid" });
const PASS: BidLabel = { text: "Pass", kind: "pass" };

test("a bid just made moves for its time at the speed; a pass buzzes for its own; one already there doesn't move", (t: TestContext) => {
  const { view, find } = page(t);
  assert.equal(view.draw(hudOf(NO_BIDS), [], 1), 0, "no bids, nothing moves");
  assert.equal(view.draw(hudOf([bid("30"), null, null, null]), [], 2), LIFT_MS / 2);
  const cutout = find("cutout");
  assert.equal(cutout.anims.length, 1);
  assert.equal(cutout.anims[0]?.ms, LIFT_MS / 2);
  assert.equal(view.draw(hudOf([bid("30"), PASS, null, null]), [], 1), BUZZ_MS, "only the pass is new");
  assert.equal(cutout.anims.length, 1, "the bid already there didn't move again");
  assert.equal(view.draw(hudOf([bid("31"), PASS, null, null]), [], 1), LIFT_MS, "a new bid in the same place moves");
  assert.equal(view.draw(hudOf([bid("32"), PASS, null, null]), [], null), 0, "a frame that doesn't move moves nothing");
  assert.equal(view.draw(hudOf([bid("32"), PASS, null, null]), [], 1), 0, "drawn, it is already there");
});

test("the trump just named pops up and glides home, its square alone wiggling, once (R-064)", (t: TestContext) => {
  const { view, find } = page(t);
  const sixes: Mark = { kind: "pip", pip: 6 };
  assert.equal(view.draw(hudOf(NO_BIDS, sixes), [], 2), ANNOUNCE_MS / 2);
  const marker = find("trump");
  const [square, caption] = marker.children;
  assert.equal(marker.anims.length, 1);
  assert.ok(
    marker.anims[0]?.frames.every((f) => f.rotate === undefined),
    "the marker as a whole doesn't turn",
  );
  assert.ok(
    square?.anims[0]?.frames.some((f) => f.rotate === "-6deg"),
    "its square does",
  );
  assert.equal(caption?.textContent, "TRUMP");
  assert.equal(caption?.anims[0]?.ms, ANNOUNCE_MS / 2 + CAPTION_FADE_MS / 2, "TRUMP is hidden, then fades in");
  assert.equal(view.draw(hudOf(NO_BIDS, sixes), [], 1), 0, "a trump already shown doesn't move again");
});

test("the caption, here a Low hand's, is hidden while its marker moves, then fades in (R-064, R-065)", (t: TestContext) => {
  const { view, find } = page(t);
  view.draw(hudOf(NO_BIDS, { kind: "nello" }), [], 1);
  const caption = find("trump").children[1] ?? assert.fail("no caption");
  assert.equal(caption.textContent, "Regular");
  const fade = caption.anims[0] ?? assert.fail("the caption doesn't fade");
  assert.equal(fade.ms, ANNOUNCE_MS + CAPTION_FADE_MS);
  assert.deepEqual(
    fade.frames.map((f: Keyframe) => [f.opacity, f.offset]),
    [
      [0, undefined],
      [0, ANNOUNCE_MS / (ANNOUNCE_MS + CAPTION_FADE_MS)],
      [1, undefined],
    ],
  );
});

test("with reduced motion nothing moves and nothing is waited for", (t: TestContext) => {
  const { view, find } = page(t, true);
  assert.equal(view.draw(hudOf([bid("30"), PASS, null, null], { kind: "nelloDoubles" }), [], 1), 0);
  assert.equal(find("cutout").anims.length, 0);
  assert.equal(find("trump").anims.length, 0);
  assert.equal(find("trump").children[1]?.textContent, "Doubles catch doubles");
});

test("only a bid, a pass or trump named moves, and never while catching up (motionOf)", () => {
  const event = (type: string): GameEvent => ({ type }) as unknown as GameEvent;
  for (const type of ["bid", "passed", "contractSet"]) {
    assert.equal(motionOf(event(type), 2, false), 2, type);
    assert.equal(motionOf(event(type), 2, true), null, `${type}, caught up`);
  }
  assert.equal(motionOf(event("played"), 2, false), null);
  assert.equal(motionOf(null, 2, false), null);
});

/** Texas Moon's HUD: three score boxes with these points, nothing else. */
function moonHud(points: readonly number[]): Hud {
  const scores = points.map((p, side) => ({ name: `P${side + 1}`, side, points: p, marks: null, line: "" }));
  return { ...hudOf([null, null, null]), scores };
}

test("Texas Moon's boxes take a hand's points one player at a time: +N or -N, a sparkle or a shake (John)", (t: TestContext) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const g = globalThis as { requestAnimationFrame?: unknown };
  // a frame at once, and so late that a count is done
  g.requestAnimationFrame = (run: (now: number) => void): void => run(performance.now() + 1e6);
  t.after(() => delete g.requestAnimationFrame);
  const { view, find } = page(t);
  view.draw(moonHud([5, 0, 2]), []);
  view.draw(moonHud([-1, 1, 2]), []);
  const boxes = [find("score", "team0"), find("score", "team1")];
  const deltas = (): string[] => boxes.map((b) => b.children.find((c) => c.classes.has("delta"))?.textContent ?? "");
  assert.deepEqual(deltas(), ["", ""], "nothing until each box's turn");
  assert.deepEqual(
    boxes.map((b) => b.children[1]?.textContent),
    ["5", "0"],
    "the old points show until then",
  );
  t.mock.timers.tick(1);
  assert.deepEqual(deltas(), ["-6", ""], "the first box loses 6 first");
  assert.ok(boxes[0]?.classes.has("lost"), "a loss shakes the box");
  assert.equal(boxes[0]?.children[1]?.textContent, "-1");
  assert.equal(deltas()[1], "", "the second box waits its turn");
  t.mock.timers.tick(STEP_MS);
  assert.equal(deltas()[1], "+1", "then the second box gains 1");
  assert.ok(boxes[1]?.classes.has("gained"), "a gain swells and sparkles");
  assert.equal(boxes[1]?.children[1]?.textContent, "1");
});
