// The ☰ Menu button (top left: the owner is left-handed) and its sheet (E1, E2): the way out at the top, then New Game
// (single player only: online rooms can't restart mid-game), Hint, Game Settings and Check for Updates. Leaving an
// online game asks first, on a card of its own in the sheet's place. Both are layers (layers.ts).

import type { Geometry } from "../ui/layout/frame.ts";
import { button, el, placeAt, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import type { Sounds } from "./sound.ts";
import type { UpdateResult } from "./update-check.ts";
import { updateButton } from "./update-check.ts";

export interface MenuActions {
  /** The way out: "Home" alone, "Leave" online. */
  readonly exitLabel: string;
  exit(): void;
  /** Leaving asks first (an online game: the seat goes to a bot). */
  readonly confirmExit: boolean;
  /** A new game with the same rules can be started now (single player). */
  readonly canRestart: boolean;
  newGame(): void;
  checkForUpdate(): Promise<UpdateResult>;
}

/** What the menu's own items open on the table: the hint and the settings sheet. */
export interface MenuItems {
  hint(): void;
  settings(): void;
}

export class Menu {
  readonly #button: HTMLButtonElement;
  readonly #sheet = el("div", "menuSheet off");
  readonly #ask = el("div", "menuSheet off");
  readonly #exit: HTMLButtonElement;
  readonly #newGame: HTMLButtonElement;
  readonly #hint: HTMLButtonElement;
  readonly #actions: MenuActions;
  readonly #sounds: Sounds;
  readonly #menu: Layer;
  readonly #asking: Layer;

  constructor(root: HTMLElement, actions: MenuActions, items: MenuItems, sounds: Sounds, layers: Layers) {
    this.#actions = actions;
    this.#sounds = sounds;
    this.#button = this.#item("☰ Menu", "menuBtn", () => this.#menu.toggle());
    const leave = (): void => {
      this.close();
      actions.exit();
    };
    this.#exit = this.#item(actions.exitLabel, "plain", () => {
      if (actions.confirmExit) this.#asking.open();
      else leave();
    });
    this.#newGame = this.#item("New Game", "plain", () => this.#closing(() => actions.newGame()));
    this.#hint = this.#item("Hint", "plain", () => this.#closing(() => items.hint()));
    const settings = this.#item("Game Settings", "plain", () => items.settings());
    const updates = updateButton("plain", () => actions.checkForUpdate(), sounds);
    this.#ask.append(
      el("div", "menuQ", "Leave this game? A bot takes your seat."),
      button("Leave", "no", leave),
      button("Stay", "plain", () => this.#asking.close()),
    );
    this.#sheet.append(this.#exit, this.#newGame, this.#hint, settings, updates);
    root.append(this.#button, this.#sheet, this.#ask);
    this.#menu = layers.add({
      parts: [this.#sheet],
      toggle: this.#button,
      dismissable: true,
      modal: false,
      show: (open) => shown(this.#sheet, open),
    });
    this.#asking = layers.add({
      parts: [this.#ask],
      dismissable: true,
      modal: false,
      show: (open) => shown(this.#ask, open),
    });
  }

  /** A button that clicks, then does its job. */
  #item(label: string, kind: string, then: () => void): HTMLButtonElement {
    return button(label, kind, () => {
      this.#sounds.play("click");
      then();
    });
  }

  /** Closes the menu so what the item shows on the table can be seen. */
  #closing(then: () => void): void {
    this.#menu.close();
    then();
  }

  place(geo: Geometry): void {
    placeAt(this.#button, geo.menu);
    for (const card of [this.#sheet, this.#ask]) {
      card.style.left = `${geo.menu.x}px`;
      card.style.top = `${geo.menu.y + geo.menu.h + 6}px`;
    }
  }

  close(): void {
    this.#menu.close();
    this.#asking.close();
  }

  /** On the screen's coming: the way out is "Home" alone and "Leave" online, and New Game is single player's only. */
  refresh(): void {
    this.#exit.textContent = this.#actions.exitLabel;
    this.#newGame.hidden = !this.#actions.canRestart;
  }

  /** Hint works only on your move. */
  canHint(on: boolean): void {
    this.#hint.disabled = !on;
  }
}
