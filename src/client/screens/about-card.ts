// The home screen's About card (E7): the game's name and the build's version stamp, nothing more. A small card over a
// scrim; a press outside closes it (a layer, layers.ts).

import { el, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";

export class AboutCard {
  readonly scrim = el("div", "scrim off");
  readonly card = el("div", "about off");
  readonly #layer: Layer;

  constructor(version: string, layers: Layers) {
    this.card.append(el("div", "aboutName", "Texas Dominoes"), el("div", "aboutVersion", `Version ${version}`));
    this.#layer = layers.add({
      parts: [this.card],
      dismissable: true,
      modal: true,
      show: (open) => {
        shown(this.scrim, open);
        shown(this.card, open);
      },
    });
  }

  open(): void {
    this.#layer.open();
  }

  close(): void {
    this.#layer.close();
  }
}
