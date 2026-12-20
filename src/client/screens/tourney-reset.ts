// The bot tournament's Reset asks which games to start again (John, 2026-12-20: "a check box where I can select the
// games I want to reset and preserve another one"): a small card in the tournament screen's look over its own scrim, a
// chip per game, none chosen at first; Erase starts the chosen games again and keeps the rest. Cancel, a press outside
// or Escape closes it.

import type { GameId } from "../../engine/games.ts";
import { GAME_IDS } from "../../engine/games.ts";
import { GAME_NAMES } from "../ui/rules.ts";
import { button, el } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { scrimLayer } from "./layers.ts";
import type { Sounds } from "./sound.ts";

export class ResetCard {
  readonly #layer: Layer;
  readonly #sounds: Sounds;
  readonly #chips = el("div", "chips");
  readonly #erase: HTMLButtonElement;
  #chosen: GameId[] = [];

  constructor(root: HTMLElement, layers: Layers, over: Layer, sounds: Sounds, onErase: (games: GameId[]) => void) {
    this.#sounds = sounds;
    const scrim = el("div", "scrim off");
    const card = el("div", "tourney tnReset off");
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-label", "Reset which games?");
    this.#erase = button("Erase", "no", () => {
      sounds.play("click");
      const games = this.#chosen;
      this.#layer.close();
      onErase(games);
    });
    const foot = el("div", "tnFoot");
    foot.append(
      this.#erase,
      button("Cancel", "plain", () => {
        sounds.play("click");
        this.#layer.close();
      }),
    );
    card.append(
      el("div", "tnHead", "Reset which games?"),
      this.#chips,
      el("div", "tnNote", "Their ratings, records and log are erased. The games you leave unticked are kept."),
      foot,
    );
    root.append(scrim, card);
    this.#layer = scrimLayer(layers, scrim, card, over);
  }

  open(): void {
    this.#chosen = [];
    this.#draw();
    this.#layer.open();
  }

  #draw(): void {
    this.#chips.replaceChildren(
      ...GAME_IDS.map((g) => {
        const on = this.#chosen.includes(g);
        const chip = button(`${on ? "☑" : "☐"} ${GAME_NAMES[g]}`, on ? "chip blue" : "chip plain", () => {
          this.#sounds.play("click");
          this.#chosen = GAME_IDS.filter((x) => (x === g ? !on : this.#chosen.includes(x)));
          this.#draw();
        });
        chip.setAttribute("aria-pressed", String(on));
        return chip;
      }),
    );
    this.#erase.disabled = this.#chosen.length === 0;
  }
}
