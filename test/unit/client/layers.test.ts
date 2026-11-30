// The pop-up layers (R-013): one open at a time, a press outside closes the open one and goes no further (UI-027),
// its own button toggles it, another layer's button takes over, a card that must be answered stays, and Escape closes
// the top one. First the rules alone (ui/layers.ts), then wired to a fake page (screens/layers.ts).

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";
import type { LayerRule } from "../../../src/client/ui/layers.ts";
import { LayerState } from "../../../src/client/ui/layers.ts";
import type { Layer } from "../../../src/client/screens/layers.ts";
import { Layers } from "../../../src/client/screens/layers.ts";

const POP: LayerRule = { dismissable: true, modal: false };
const SHEET: LayerRule = { dismissable: true, modal: true };
const MUST: LayerRule = { dismissable: false, modal: true };
const OUTSIDE = { inside: null, toggle: null };

test("opening a layer closes the one that was open", () => {
  const state = new LayerState();
  const menu = state.add(POP);
  const bones = state.add(POP);
  assert.deepEqual(state.show(menu), []);
  assert.deepEqual(state.show(bones), [menu]);
  assert.equal(state.open, bones);
  assert.deepEqual(state.show(bones), [], "opening the open layer closes nothing");
  assert.deepEqual(state.hide(menu), [], "closing a closed layer changes nothing");
  assert.deepEqual(state.hide(bones), [bones]);
  assert.equal(state.open, null);
});

test("a layer opened over another stacks on it, and closing the one under closes both", () => {
  const state = new LayerState();
  const card = state.add(SHEET);
  const settings = state.add({ ...SHEET, over: card });
  state.show(card);
  assert.deepEqual(state.show(settings), [], "the card stays open under it");
  assert.equal(state.open, settings);
  assert.equal(state.isOpen(card), true);
  assert.deepEqual(state.show(card), [settings], "opening the card again brings it back to the top");
  state.show(settings);
  assert.deepEqual(state.hide(card), [settings, card], "top first");
  assert.equal(state.isOpen(settings), false);
});

test("a layer that opens over one that is closed opens alone", () => {
  const state = new LayerState();
  const card = state.add(SHEET);
  const menu = state.add(POP);
  const settings = state.add({ ...SHEET, over: card });
  state.show(menu);
  assert.deepEqual(state.show(settings), [menu]);
  assert.equal(state.isOpen(card), false);
});

test("a press outside, or Escape, closes only the top layer", () => {
  const state = new LayerState();
  const card = state.add(SHEET);
  const settings = state.add({ ...SHEET, over: card });
  state.show(card);
  state.show(settings);
  assert.deepEqual(state.press({ inside: card, toggle: null }), {
    closed: settings,
    swallow: true,
  });
  assert.equal(state.open, card);
  state.show(settings);
  assert.equal(state.escape(), settings);
  assert.equal(state.escape(), card);
  assert.equal(state.open, null);
});

test("a press outside closes the open layer and is swallowed", () => {
  const state = new LayerState();
  const menu = state.add(POP);
  state.show(menu);
  assert.deepEqual(state.press(OUTSIDE), { closed: menu, swallow: true });
  assert.equal(state.open, null);
  assert.deepEqual(state.press(OUTSIDE), { closed: null, swallow: false }, "with nothing open a press is the page's");
});

test("a press inside, or on its own button, leaves the layer to them", () => {
  const state = new LayerState();
  const menu = state.add(POP);
  state.show(menu);
  assert.deepEqual(state.press({ inside: menu, toggle: null }), {
    closed: null,
    swallow: false,
  });
  assert.deepEqual(state.press({ inside: null, toggle: menu }), {
    closed: null,
    swallow: false,
  });
  assert.equal(state.open, menu);
});

test("a press on another layer's button closes this one and goes on to that button", () => {
  const state = new LayerState();
  const menu = state.add(POP);
  const bones = state.add(POP);
  state.show(menu);
  assert.deepEqual(state.press({ inside: null, toggle: bones }), {
    closed: menu,
    swallow: false,
  });
});

test("over a scrim, nothing under it is reached, other layers' buttons included", () => {
  const state = new LayerState();
  const rules = state.add(SHEET);
  const menu = state.add(POP);
  state.show(rules);
  assert.deepEqual(state.press({ inside: null, toggle: menu }), {
    closed: rules,
    swallow: true,
  });
});

test("a card that must be answered ignores presses outside and Escape", () => {
  const state = new LayerState();
  const replaced = state.add(MUST);
  state.show(replaced);
  assert.deepEqual(state.press(OUTSIDE), { closed: null, swallow: false });
  assert.equal(state.escape(), null);
  assert.equal(state.open, replaced);
});

test("Escape closes the open layer", () => {
  const state = new LayerState();
  const menu = state.add(POP);
  assert.equal(state.escape(), null);
  state.show(menu);
  assert.equal(state.escape(), menu);
  assert.equal(state.open, null);
});

test("a layer that was never added is a mistake", () => {
  assert.throws(() => new LayerState().show(0), RangeError);
});

// A page just big enough for Layers: listeners by type, elements that know what they contain, and events that record
// whether they were stopped.

class FakeElement {
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  contains(node: unknown): boolean {
    return node === this || this.children.some((child) => child.contains(node));
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
}

class FakeEvent {
  prevented = false;
  stopped = false;
  readonly target: FakeElement | null;
  readonly isPrimary = true;
  readonly button: number;
  readonly key: string;
  constructor(target: FakeElement | null, options: { button?: number; key?: string } = {}) {
    this.target = target;
    this.button = options.button ?? 0;
    this.key = options.key ?? "";
  }
  preventDefault(): void {
    this.prevented = true;
  }
  stopPropagation(): void {
    this.stopped = true;
  }
}

class FakePage {
  readonly #listeners = new Map<string, ((e: FakeEvent) => void)[]>();
  addEventListener(type: string, listener: (e: FakeEvent) => void): void {
    this.#listeners.set(type, [...(this.#listeners.get(type) ?? []), listener]);
  }
  fire(type: string, event: FakeEvent): FakeEvent {
    for (const listener of this.#listeners.get(type) ?? []) listener(event);
    return event;
  }
  /** A whole tap: down, up and its click; returns the click. */
  tap(target: FakeElement | null, button = 0): FakeEvent {
    this.fire("pointerdown", new FakeEvent(target, { button }));
    this.fire("pointerup", new FakeEvent(target, { button }));
    return this.fire("click", new FakeEvent(target, { button }));
  }
}

interface Rig {
  readonly page: FakePage;
  readonly layers: Layers;
  readonly felt: FakeElement;
}

function rig(): Rig {
  const page = new FakePage();
  return {
    page,
    layers: new Layers(page as unknown as Document),
    felt: new FakeElement(),
  };
}

interface Popup {
  readonly layer: Layer;
  readonly panel: FakeElement;
  readonly toggle: FakeElement;
  readonly shows: boolean[];
  dismissals: number;
}

function popup(layers: Layers, rule: LayerRule): Popup {
  const panel = new FakeElement();
  panel.children.push(new FakeElement());
  const toggle = new FakeElement();
  const shows: boolean[] = [];
  const made: Popup = {
    layer: layers.add({
      ...rule,
      parts: [panel as unknown as HTMLElement],
      toggle: toggle as unknown as HTMLElement,
      show: (open) => shows.push(open),
      dismissed: () => {
        made.dismissals += 1;
      },
    }),
    panel,
    toggle,
    shows,
    dismissals: 0,
  };
  return made;
}

test("on the page: the button toggles its layer and says whether it is open", () => {
  const { layers } = rig();
  const menu = popup(layers, POP);
  assert.equal(menu.toggle.attributes.get("aria-expanded"), "false");
  menu.layer.toggle();
  assert.equal(menu.layer.isOpen, true);
  assert.equal(menu.toggle.attributes.get("aria-expanded"), "true");
  menu.layer.open();
  menu.layer.toggle();
  assert.deepEqual(menu.shows, [true, false], "each change is drawn once");
  assert.equal(menu.dismissals, 0, "the owner closing it is not the player dismissing it");
});

test("on the page: a tap outside closes the layer and its click reaches nothing", () => {
  const { page, layers, felt } = rig();
  const menu = popup(layers, POP);
  menu.layer.open();
  const down = page.fire("pointerdown", new FakeEvent(felt));
  assert.equal(menu.layer.isOpen, false);
  assert.equal(menu.dismissals, 1);
  assert.equal(down.prevented, true, "the press can't start a drag or a slider under it");
  assert.equal(page.fire("touchstart", new FakeEvent(felt)).prevented, true);
  page.fire("pointerup", new FakeEvent(felt));
  const click = page.fire("click", new FakeEvent(felt));
  assert.equal(click.stopped && click.prevented, true);
  assert.equal(page.tap(felt).stopped, false, "the next tap is the page's again");
});

test("on the page: taps inside and on its own button are left alone", () => {
  const { page, layers } = rig();
  const menu = popup(layers, POP);
  menu.layer.open();
  const child = menu.panel.children[0] ?? null;
  assert.equal(page.tap(child).stopped, false);
  assert.equal(menu.layer.isOpen, true);
  assert.equal(page.tap(menu.toggle).stopped, false, "its click goes to the button, which toggles it");
  assert.equal(menu.layer.isOpen, true, "the press alone did not close it");
});

test("on the page: another layer's button closes this one and its click opens that one", () => {
  const { page, layers } = rig();
  const menu = popup(layers, POP);
  const bones = popup(layers, POP);
  menu.layer.open();
  page.fire("pointerdown", new FakeEvent(bones.toggle));
  assert.equal(menu.layer.isOpen, false);
  page.fire("pointerup", new FakeEvent(bones.toggle));
  assert.equal(page.fire("click", new FakeEvent(bones.toggle)).stopped, false);
});

test("on the page: other mouse buttons don't close anything", () => {
  const { page, layers, felt } = rig();
  const menu = popup(layers, POP);
  menu.layer.open();
  page.tap(felt, 2);
  assert.equal(menu.layer.isOpen, true);
});

test("on the page: a click long after a swallowed press is the page's", (t: TestContext) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { page, layers, felt } = rig();
  const menu = popup(layers, POP);
  menu.layer.open();
  page.fire("pointerdown", new FakeEvent(felt));
  page.fire("pointerup", new FakeEvent(felt));
  t.mock.timers.tick(1000);
  assert.equal(page.fire("click", new FakeEvent(felt)).stopped, false);
});

test("on the page: Escape closes the open layer, but not one that must be answered", () => {
  const { page, layers } = rig();
  const menu = popup(layers, POP);
  const replaced = popup(layers, MUST);
  menu.layer.open();
  page.fire("keydown", new FakeEvent(null, { key: "Enter" }));
  assert.equal(menu.layer.isOpen, true);
  const escape = page.fire("keydown", new FakeEvent(null, { key: "Escape" }));
  assert.equal(menu.layer.isOpen, false);
  assert.equal(menu.dismissals, 1);
  assert.equal(escape.prevented, true);
  replaced.layer.open();
  page.fire("keydown", new FakeEvent(null, { key: "Escape" }));
  assert.equal(replaced.layer.isOpen, true);
});

test("on the page: a tap on the card under a sheet opened over it closes only the sheet, and reaches nothing", () => {
  const { page, layers } = rig();
  const card = popup(layers, SHEET);
  const settings = popup(layers, { ...SHEET, over: card.layer.id });
  card.layer.open();
  settings.layer.open();
  const start = card.panel.children[0] ?? null;
  assert.equal(page.tap(start).stopped, true, "the card's Start under the sheet is not pressed");
  assert.equal(settings.layer.isOpen, false);
  assert.equal(card.layer.isOpen, true);
  assert.deepEqual(card.shows, [true], "the card under it is never redrawn");
  settings.layer.open();
  card.layer.close();
  assert.deepEqual(settings.shows, [true, false, true, false], "closing the card closes the sheet over it");
  assert.equal(settings.dismissals, 1);
});
