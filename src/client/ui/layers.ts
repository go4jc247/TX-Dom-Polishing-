// The pop-up layers over a screen (R-013), as plain rules: which one is open, and what a press or Escape does to it.
// One layer is open at a time: opening one closes the other. A press outside the open layer closes it and is
// swallowed, so the same press can't also work what lies under it (UI-027). A press on the open layer's own button is
// left to that button, which toggles it; a press on another layer's button closes this layer and goes on to open
// that one (unless this layer has a scrim over the page). A layer that must be answered ignores presses outside and
// Escape. screens/layers.ts wires these rules to the page.

export interface LayerRule {
  /** A press outside it, or Escape, closes it. Off for a card that must be answered. */
  readonly dismissable: boolean;
  /** It has a scrim: nothing under it can be used while it is open, other layers' buttons included. */
  readonly modal: boolean;
}

/** Where a press landed: inside a layer's elements and on a layer's button, as layer ids, or null for neither. */
export interface Hit {
  readonly inside: number | null;
  readonly toggle: number | null;
}

/** What a press did: the layer it closed (or null), and whether the press stops there. */
export interface Pressed {
  readonly closed: number | null;
  readonly swallow: boolean;
}

const NOTHING: Pressed = { closed: null, swallow: false };

/** The layers of one page and which of them is open. */
export class LayerState {
  readonly #rules: LayerRule[] = [];
  #open: number | null = null;

  /** Adds a layer, closed; returns its id. */
  add(rule: LayerRule): number {
    this.#rules.push(rule);
    return this.#rules.length - 1;
  }

  get open(): number | null {
    return this.#open;
  }

  /** Opens a layer; returns the one this closed, or null. */
  show(id: number): number | null {
    this.#rule(id);
    const was = this.#open;
    this.#open = id;
    return was === id ? null : was;
  }

  /** Closes a layer; true when it was open. */
  hide(id: number): boolean {
    this.#rule(id);
    if (this.#open !== id) return false;
    this.#open = null;
    return true;
  }

  /** A press anywhere on the page. */
  press(hit: Hit): Pressed {
    const open = this.#open;
    if (open === null || hit.inside === open || hit.toggle === open) return NOTHING;
    const rule = this.#rule(open);
    if (!rule.dismissable) return NOTHING;
    this.#open = null;
    return { closed: open, swallow: hit.toggle === null || rule.modal };
  }

  /** Escape closes the open layer when it may be dismissed; returns the one it closed, or null. */
  escape(): number | null {
    const open = this.#open;
    if (open === null || !this.#rule(open).dismissable) return null;
    this.#open = null;
    return open;
  }

  #rule(id: number): LayerRule {
    const rule = this.#rules[id];
    if (rule === undefined) throw new RangeError(`no layer ${id}`);
    return rule;
  }
}
