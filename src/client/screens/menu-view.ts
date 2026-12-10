// The ☰ Menu button (top left: the owner is left-handed) and its sheet (E1, E2): the way out at the top, then New Game
// (single player only: online rooms can't restart mid-game), Hint, Game Settings and Check for Updates. Leaving an
// online game asks first, on a card of its own in the sheet's place. Both are layers (layers.ts). Beside the menu sits
// the sound button with its volume sliders (sound-button.ts, John).

import type { Geometry } from "../ui/layout/frame.ts";
import { button, el, placeAt, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import type { Sounds } from "./sound.ts";
import { SoundButton } from "./sound-button.ts";
import type { UpdateResult } from "./update-check.ts";
import { updateButton } from "./update-check.ts";

/** The space between the Menu button and the sound button, the layout's gap (layout/frame.ts GAP). */
const SOUND_GAP = 6;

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
  /** Watching a study game (bot analysis): its speed's name, shown on a button beside the sound button; else null. */
  readonly replaySpeed: string | null;
  cycleReplaySpeed(): void;
}

/** What the menu's own items open on the table: the hint and the settings sheet. */
export interface MenuItems {
  hint(): void;
  settings(): void;
}

export class Menu {
  readonly #button: HTMLButtonElement;
  readonly #sound: SoundButton;
  /** The replay's speed, beside the sound button, while a study game is watched. */
  readonly #speed: HTMLButtonElement;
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
    this.#sound = new SoundButton(root, sounds, layers);
    this.#speed = this.#item("Normal", "menuBtn speedBtn", () => {
      actions.cycleReplaySpeed();
      this.#speed.textContent = actions.replaySpeed ?? "";
    });
    this.#speed.hidden = true;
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
    // The bot analysis page: replays of the study games where the bots chose badly (John, 2026-12-10).
    const analysis = this.#item("Bot Analysis", "plain", () => location.assign("analyze.html"));
    this.#ask.append(
      el("div", "menuQ", "Leave this game? A bot takes your seat."),
      button("Leave", "no", leave),
      button("Stay", "plain", () => this.#asking.close()),
    );
    this.#sheet.append(this.#exit, this.#newGame, this.#hint, settings, analysis, updates);
    root.append(this.#button, this.#speed, this.#sheet, this.#ask);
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

  /**
   * Upright the menu's box holds the Menu button and the sound button beside it; sideways the menu lies on the table,
   * where a wider box would squeeze it, so the sound button sits in the side panel's top row, left of BONES; where
   * BONES is a strip down the right edge (Tennessee 51), where the layout says (geo.sound).
   */
  place(geo: Geometry): void {
    const { x, y, w, h } = geo.menu;
    const { bones } = geo;
    // As a square, the ☰ alone (John's game, Tennessee 51 sideways).
    this.#button.textContent = w <= h ? "☰" : "☰ Menu";
    if (geo.sound !== null) {
      placeAt(this.#button, geo.menu);
      this.#sound.place(geo.sound, true, geo.w);
    } else if (geo.sideways) {
      placeAt(this.#button, geo.menu);
      const side = bones.h;
      this.#sound.place({ x: bones.x - SOUND_GAP - side, y: bones.y, w: side, h: side }, true, geo.w);
    } else {
      placeAt(this.#button, { x, y, w: w - h - SOUND_GAP, h });
      this.#sound.place({ x: x + w - h, y, w: h, h }, geo.sideways, geo.w);
    }
    // Upright, the replay's speed button sits just right of the sound button (portrait only, John).
    placeAt(this.#speed, { x: x + w + SOUND_GAP, y, w: 2 * h, h });
    this.#speed.style.visibility = geo.sideways ? "hidden" : "";
    for (const card of [this.#sheet, this.#ask]) {
      card.style.left = `${geo.menu.x}px`;
      card.style.top = `${geo.menu.y + geo.menu.h + 6}px`;
    }
  }

  close(): void {
    this.#menu.close();
    this.#asking.close();
    this.#sound.close();
  }

  /** On the screen's coming: the way out is "Home" alone and "Leave" online, and New Game is single player's only. */
  refresh(): void {
    this.#exit.textContent = this.#actions.exitLabel;
    this.#newGame.hidden = !this.#actions.canRestart;
    this.#speed.hidden = this.#actions.replaySpeed === null;
    this.#speed.textContent = this.#actions.replaySpeed ?? "";
  }

  /** Hint works only on your move. */
  canHint(on: boolean): void {
    this.#hint.disabled = !on;
  }
}
