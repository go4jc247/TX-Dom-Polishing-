// The partner signal explained (R-087): the sheet the ⓘ on a bot team-mate's tag opens. John's words for the
// strategy the bots play by, kept short, so a player can signal their doubles to a bot partner who bid.

import { el } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { sheetLayer } from "./layers.ts";

/** The sheet's lines: a heading, the rule, its two cases, and how to turn it off. */
export const SIGNAL_INFO = {
  head: "Your partner's signal",
  lead: "When your partner leads trump and you can't follow or give count, throw a low domino to tell them about your doubles:",
  cases: [
    "Have a double? Throw a low domino with that number on its high end. Holding the 5-5, throw the 5-2.",
    "No double to show? Throw a domino you hold neither double of.",
  ],
  never: "Never give up a high domino or a double to signal.",
  setting: "Turn this on or off with the rules when you start a game (Bots: partner signal).",
} as const;

export class SignalInfo {
  readonly #layer: Layer;

  constructor(root: HTMLElement, layers: Layers) {
    const scrim = el("div", "scrim off");
    const sheet = el("div", "sheet off signalSheet");
    const list = el("ul", "signalCases");
    list.append(...SIGNAL_INFO.cases.map((line) => el("li", "", line)));
    sheet.append(
      el("div", "sheetHead", SIGNAL_INFO.head),
      el("p", "", SIGNAL_INFO.lead),
      list,
      el("p", "signalNever", SIGNAL_INFO.never),
      el("p", "signalSetting", SIGNAL_INFO.setting),
    );
    root.append(scrim, sheet);
    this.#layer = sheetLayer(layers, scrim, sheet);
  }

  open(): void {
    this.#layer.open();
  }
}
