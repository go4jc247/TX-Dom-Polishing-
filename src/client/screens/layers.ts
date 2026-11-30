// The page's pop-up layers (R-013): the menu, the leave question, the BONES drawer, the rules card and the banners'
// cards each join here, and ui/layers.ts decides what is open and what a press or Escape does. The page has one set
// of listeners, in the capture phase, so a press that closes a layer is seen before anything under it gets it; its
// click (and its mouse-down and touch, which would start a slider) is stopped there (UI-027).

import type { LayerRule } from "../ui/layers.ts";
import { LayerState } from "../ui/layers.ts";
import { shown } from "./dom.ts";
import { swipeToClose } from "./sheet-swipe.ts";

export interface LayerSpec extends LayerRule {
  /** Its elements: a press on any of them is inside it. */
  readonly parts: readonly HTMLElement[];
  /** The button that opens and closes it, if it has one. */
  readonly toggle?: HTMLElement;
  /** Draws it open or closed. */
  show(open: boolean): void;
  /** The player closed it: a press outside it, or Escape. */
  dismissed?(): void;
}

/** One layer, as its owner uses it. Each call only draws when what is open changes. */
export interface Layer {
  /** Its id, for a layer that opens over it (LayerRule.over). */
  readonly id: number;
  /** It is open, on top or under a layer opened over it. */
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  toggle(): void;
}

/** How long after a swallowed press ends its click may still arrive. */
const CLICK_WAIT_MS = 600;

export class Layers {
  readonly #state = new LayerState();
  readonly #specs: LayerSpec[] = [];
  /** A press closed a layer: its click is still to come and goes nowhere. */
  #swallowing = false;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(page: Document) {
    page.addEventListener("pointerdown", (e) => this.#press(e), true);
    page.addEventListener("touchstart", (e) => this.#swallow(e), { capture: true, passive: false });
    page.addEventListener("click", (e) => this.#click(e), true);
    page.addEventListener("pointerup", () => this.#ended(), true);
    page.addEventListener("pointercancel", () => this.#ended(), true);
    page.addEventListener("keydown", (e) => this.#key(e));
  }

  /** Adds a layer, closed. */
  add(spec: LayerSpec): Layer {
    const id = this.#state.add(spec);
    this.#specs.push(spec);
    spec.toggle?.setAttribute("aria-expanded", "false");
    const isOpen = (): boolean => this.#state.isOpen(id);
    return {
      id,
      get isOpen() {
        return isOpen();
      },
      open: () => this.#open(id),
      close: () => this.#close(id),
      toggle: () => (isOpen() ? this.#close(id) : this.#open(id)),
    };
  }

  #open(id: number): void {
    const was = this.#state.isOpen(id);
    for (const closed of this.#state.show(id)) this.#draw(closed, false);
    if (!was) this.#draw(id, true);
  }

  #close(id: number): void {
    for (const closed of this.#state.hide(id)) this.#draw(closed, false);
  }

  #draw(id: number, open: boolean): void {
    const spec = this.#specs[id];
    spec?.show(open);
    spec?.toggle?.setAttribute("aria-expanded", String(open));
  }

  #dismissed(id: number): void {
    this.#draw(id, false);
    this.#specs[id]?.dismissed?.();
  }

  #press(e: PointerEvent): void {
    if (!e.isPrimary || e.button !== 0) return;
    this.#stopSwallowing();
    // A pointer event's target is always a node on the page.
    const target = e.target as Node | null;
    const pressed = this.#state.press({
      inside: this.#find((spec) => spec.parts.some((part) => part.contains(target))),
      toggle: this.#find((spec) => spec.toggle?.contains(target) === true),
    });
    if (pressed.closed === null) return;
    this.#dismissed(pressed.closed);
    if (!pressed.swallow) return;
    this.#swallowing = true;
    e.preventDefault();
  }

  #find(test: (spec: LayerSpec) => boolean): number | null {
    const id = this.#specs.findIndex(test);
    return id < 0 ? null : id;
  }

  #swallow(e: Event): void {
    if (this.#swallowing) e.preventDefault();
  }

  #click(e: MouseEvent): void {
    if (!this.#swallowing) return;
    this.#stopSwallowing();
    e.preventDefault();
    e.stopPropagation();
  }

  /** The press ended: its click comes soon or never. */
  #ended(): void {
    if (!this.#swallowing) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#stopSwallowing(), CLICK_WAIT_MS);
  }

  #stopSwallowing(): void {
    this.#swallowing = false;
    clearTimeout(this.#timer);
  }

  #key(e: KeyboardEvent): void {
    if (e.key !== "Escape") return;
    const closed = this.#state.escape();
    if (closed === null) return;
    e.preventDefault();
    this.#dismissed(closed);
  }
}

/**
 * A card over its own scrim (the home screen's cards, the game's settings sheet, the domino picker): a press outside
 * it, or Escape, closes it. `over` is the layer it opens on, which stays open under it.
 */
export function scrimLayer(layers: Layers, scrim: HTMLElement, card: HTMLElement, over?: Layer): Layer {
  const show = (open: boolean): void => {
    shown(scrim, open);
    shown(card, open);
  };
  const spec: LayerSpec = { parts: [card], dismissable: true, modal: true, show };
  return layers.add(over === undefined ? spec : { ...spec, over: over.id });
}

/**
 * A sheet from the bottom over its own scrim (the home screen's rules card and its Game Settings sheet, the game's
 * settings sheet): a scrimLayer that a swipe down also closes (R-030), and only it: a layer under it stays open.
 */
export function sheetLayer(layers: Layers, scrim: HTMLElement, sheet: HTMLElement, over?: Layer): Layer {
  const layer = scrimLayer(layers, scrim, sheet, over);
  swipeToClose(sheet, scrim, () => layer.close());
  return layer;
}
