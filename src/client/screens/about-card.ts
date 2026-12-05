// The home screen's About card (E7): the game's name, the version number to read out ("Version 15.12", John
// 2026-12-04) and under it, small, the build's stamp. A small card over a scrim; a press outside closes it (a layer,
// layers.ts).

import { el } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { scrimLayer } from "./layers.ts";

export class AboutCard {
  readonly scrim = el("div", "scrim off");
  readonly card = el("div", "about off");
  readonly #layer: Layer;

  constructor(label: string, version: string, layers: Layers) {
    const number = el("div", "aboutVersion", label === "" ? `Version ${version}` : `Version ${label}`);
    this.card.append(el("div", "aboutName", "Texas Dominoes"), number);
    if (label !== "") this.card.append(el("div", "aboutBuild", `build ${version.slice(0, 8)}`));
    this.#layer = scrimLayer(layers, this.scrim, this.card);
  }

  open(): void {
    this.#layer.open();
  }

  close(): void {
    this.#layer.close();
  }
}
