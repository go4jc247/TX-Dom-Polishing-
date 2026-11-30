// The pop-up layers over a screen (R-013), as plain rules: which are open, and what a press or Escape does to them.
// One layer is open at a time: opening one closes the others. The exception is a layer that opens over another (the
// home screen's Game Settings sheet over the game's setup card): it stacks on that one, which stays open under it,
// and closing that one closes it too. A press outside the top layer closes it, only it, and is swallowed, so the same
// press can't also work what lies under it (UI-027). A press on the top layer's own button is left to that button,
// which toggles it; a press on another layer's button closes the top layer and goes on to open that one (unless the
// top layer has a scrim over the page). A layer that must be answered ignores presses outside and Escape. Escape
// closes the top layer. screens/layers.ts wires these rules to the page.

export interface LayerRule {
  /** A press outside it, or Escape, closes it. Off for a card that must be answered. */
  readonly dismissable: boolean;
  /** It has a scrim: nothing under it can be used while it is open, other layers' buttons included. */
  readonly modal: boolean;
  /** The layer it opens over, which stays open under it. */
  readonly over?: number;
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

/** The layers of one page and which of them are open. */
export class LayerState {
  readonly #rules: LayerRule[] = [];
  /** The open layers, bottom first: one, or a layer and those opened over it. */
  #open: number[] = [];

  /** Adds a layer, closed; returns its id. */
  add(rule: LayerRule): number {
    this.#rules.push(rule);
    return this.#rules.length - 1;
  }

  /** The top open layer, or null. */
  get open(): number | null {
    return this.#open.at(-1) ?? null;
  }

  isOpen(id: number): boolean {
    return this.#open.includes(id);
  }

  /** Opens a layer on top; returns the layers this closed, top first. */
  show(id: number): number[] {
    const over = this.#rule(id).over;
    if (this.isOpen(id)) return this.#closeFrom(this.#open.indexOf(id) + 1);
    const base = over === undefined ? -1 : this.#open.indexOf(over);
    const closed = this.#closeFrom(base + 1);
    this.#open.push(id);
    return closed;
  }

  /** Closes a layer and every layer over it; returns those it closed, top first. */
  hide(id: number): number[] {
    this.#rule(id);
    const at = this.#open.indexOf(id);
    return at < 0 ? [] : this.#closeFrom(at);
  }

  /** A press anywhere on the page. */
  press(hit: Hit): Pressed {
    const top = this.open;
    if (top === null || hit.inside === top || hit.toggle === top) return NOTHING;
    const rule = this.#rule(top);
    if (!rule.dismissable) return NOTHING;
    this.#open.pop();
    return { closed: top, swallow: hit.toggle === null || rule.modal };
  }

  /** Escape closes the top layer when it may be dismissed; returns the one it closed, or null. */
  escape(): number | null {
    const top = this.open;
    if (top === null || !this.#rule(top).dismissable) return null;
    this.#open.pop();
    return top;
  }

  /** Closes the open layers from this place in the stack up; returns them, top first. */
  #closeFrom(at: number): number[] {
    return this.#open.splice(at).reverse();
  }

  #rule(id: number): LayerRule {
    const rule = this.#rules[id];
    if (rule === undefined) throw new RangeError(`no layer ${id}`);
    return rule;
  }
}
