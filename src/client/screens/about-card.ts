// The home screen's About card (E7): the game's name and the build's version stamp, nothing more. A small card over a
// scrim; a press outside closes it (a layer, layers.ts).

import { el } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { scrimLayer } from "./layers.ts";

export class AboutCard {
  readonly scrim = el("div", "scrim off");
  readonly card = el("div", "about off");
  readonly #layer: Layer;

  constructor(version: string, layers: Layers) {
    this.card.append(el("div", "aboutName", "Texas Dominoes"), el("div", "aboutVersion", `Version ${version}`));
    this.#layer = scrimLayer(layers, this.scrim, this.card);
  }

  open(): void {
    this.#layer.open();
  }

  close(): void {
    this.#layer.close();
  }
}
