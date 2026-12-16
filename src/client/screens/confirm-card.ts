// Giving up a tournament asks first (John, 2026-12-15: "just have a pop up to confirm or cancel"): a small card in
// the tournament screen's look over its own scrim, Give up or Cancel. Cancel, a press outside or Escape closes it.

import { button, el } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { scrimLayer } from "./layers.ts";

export class ConfirmCard {
  readonly #layer: Layer;

  constructor(root: HTMLElement, layers: Layers, over: Layer, onGiveUp: () => void) {
    const scrim = el("div", "scrim pdScrim off");
    const card = el("div", "bracket staged-confirm off");
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-label", "Give up the tournament?");
    const foot = el("div", "brFoot");
    foot.append(
      button("Give up", "no", () => {
        this.#layer.close();
        onGiveUp();
      }),
      button("Cancel", "plain", () => this.#layer.close()),
    );
    card.append(
      el("div", "cfTitle", "Give up the tournament?"),
      el("div", "cfText", "You'll be out, and this tournament ends."),
      foot,
    );
    root.append(scrim, card);
    this.#layer = scrimLayer(layers, scrim, card, over);
  }

  open(): void {
    this.#layer.open();
  }
}
