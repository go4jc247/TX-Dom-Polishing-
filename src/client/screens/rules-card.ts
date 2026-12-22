// The home screen's rules card, for a new room: which game, as John's logos at the top, and the button that starts
// it. A new single-player game picks its game on the home screen itself (game-pick.ts) and uses this for the chosen
// game, its house rules and its start, without the card. The house rules (ui/rules.ts names them) wait behind its Game Settings button (R-029), as chips on a
// sheet that opens over the card. Each change is kept at once, so the next game starts as this one did. Both are
// layers (layers.ts) with a scrim; a press outside the sheet, or a swipe down on it, closes only the sheet.

import logoMoon from "../../../assets/images/logo-moon.png";
import logoT42 from "../../../assets/images/logo-t42.png";
import logoTn51 from "../../../assets/images/logo-tn51.png";
import type { GameId, Options } from "../../engine/games.ts";
import { parseOptions } from "../../engine/t42/options.ts";
import type { KeyValue } from "../net/local-store.ts";
import { readKey, writeKey } from "../net/local-store.ts";
import type { Rule } from "../ui/rules.ts";
import { everyRule, GAME_NAMES, GAMES_OFFERED, keptGame, keptOptions, optionsToKeep, rulesFor } from "../ui/rules.ts";
import type { ChipGroup } from "./dom.ts";
import { button, chipGroup, el } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { sheetLayer } from "./layers.ts";
import type { Sounds } from "./sound.ts";
import { offers3d, seen3d, set3d, wants3d } from "./table3d-link.ts";

export const OPTIONS_KEY = "tx42.options";
const GAME_KEY = "tx42.game";

/** Each game's logo. */
const LOGOS: { readonly [Id in GameId]: string } = { t42: logoT42, tn51: logoTn51, moon: logoMoon };

export interface RulesCardActions {
  go(game: GameId, options: Options): void;
}

export class RulesCard {
  /** The card and the sheet with their scrims, in the order they stack: the screen appends them. */
  readonly nodes: readonly HTMLElement[];
  readonly #go: HTMLButtonElement;
  readonly #games: ChipGroup;
  /** The Game Settings sheet's list: the chosen game's rules, put in when the sheet opens. */
  readonly #list = el("div", "rules");
  readonly #settings = el("div", "sheet over off");
  readonly #groups = new Map<keyof Options, ChipGroup>();
  /** Each rule's name, which carries the game's numbers. */
  readonly #names = new Map<keyof Options, HTMLElement>();
  readonly #rows = new Map<keyof Options, HTMLElement>();
  readonly #storage: KeyValue;
  readonly #sounds: Sounds;
  readonly #card: Layer;
  readonly #sheet: Layer;
  readonly #actions: RulesCardActions;
  #game: GameId;
  #options: Options;
  /** The rules as they were when editing them on the home screen began, for Cancel. */
  #before: Options | null = null;
  /** Texas 42's 3D table choice (R-200): Off or On, tagged New until 3D is first chosen. */
  readonly #row3d = el("div", "rule rule3d");
  readonly #new3d = el("span", "newTag", "New");
  readonly #group3d: ChipGroup;

  constructor(storage: KeyValue, sounds: Sounds, actions: RulesCardActions, layers: Layers) {
    this.#storage = storage;
    this.#sounds = sounds;
    this.#game = keptGame(readKey(storage, GAME_KEY));
    this.#options = keptOptions(readKey(storage, OPTIONS_KEY));
    this.#go = button("Start", "go", () => {
      sounds.play("click");
      this.start();
    });
    this.#actions = actions;
    const back = button("Back", "plain", () => {
      sounds.play("click");
      this.close();
    });
    const settings = button("Game Settings", "plain", () => this.openSettings());
    this.#games = this.#gameRow();
    for (const rule of everyRule()) this.#row(rule);
    this.#group3d = chipGroup(["Off", "On"], (i) => this.#pick3d(i === 1));
    const name3d = el("div", "ruleName", "3D table");
    if (!seen3d(storage)) name3d.append(this.#new3d);
    this.#row3d.append(name3d, this.#group3d.node);
    const buttons = el("div", "pair");
    buttons.append(back, this.#go);
    const card = el("div", "sheet off");
    card.append(this.#games.node, settings, buttons);
    this.#settings.append(el("div", "sheetHead", "Game Settings"), this.#list);
    const cardScrim = el("div", "scrim off");
    const settingsScrim = el("div", "scrim off");
    this.nodes = [cardScrim, card, settingsScrim, this.#settings];
    this.#games.paint(GAMES_OFFERED.indexOf(this.#game));
    this.#card = sheetLayer(layers, cardScrim, card);
    this.#sheet = sheetLayer(layers, settingsScrim, this.#settings, this.#card);
  }

  open(goLabel: string): void {
    this.#go.textContent = goLabel;
    this.#card.open();
  }

  /** Closes the card, and the Game Settings sheet with it. */
  close(): void {
    this.#card.close();
  }

  lock(locked: boolean): void {
    this.#go.disabled = locked;
  }

  /** The game chosen last, kept on this device. */
  get game(): GameId {
    return this.#game;
  }

  /** Starts the chosen game with its house rules. */
  start(): void {
    this.#actions.go(this.#game, this.#options);
  }

  /** A logo button for each game; the logo is the button's whole face, named for screen readers by its alt text. */
  #gameRow(): ChipGroup {
    const group = chipGroup(
      GAMES_OFFERED.map((game) => GAME_NAMES[game]),
      (i) => this.choose(GAMES_OFFERED[i]),
    );
    group.node.classList.add("games");
    GAMES_OFFERED.forEach((game, i) => {
      const logo = el("img", "gameLogo");
      logo.src = LOGOS[game];
      logo.alt = GAME_NAMES[game];
      group.node.children[i]?.replaceChildren(logo);
    });
    return group;
  }

  #row(rule: Rule): void {
    const group = chipGroup(
      rule.choices.map(([, label]) => label),
      (i) => this.#pick(rule.key, rule.choices[i]?.[0]),
    );
    this.#groups.set(rule.key, group);
    const name = el("div", "ruleName", rule.label);
    this.#names.set(rule.key, name);
    const row = el("div", "rule");
    row.append(name, group.node);
    this.#rows.set(rule.key, row);
  }

  /** Chooses the game, and keeps the choice on this device. */
  choose(game: GameId | undefined): void {
    this.#sounds.play("click");
    if (game === undefined) return;
    this.#game = game;
    writeKey(this.#storage, GAME_KEY, game);
    this.#games.paint(GAMES_OFFERED.indexOf(game));
  }

  #pick(key: keyof Options, value: unknown): void {
    this.#sounds.play("click");
    const next = parseOptions({ ...this.#options, [key]: value });
    if (typeof next === "string") return;
    this.#options = next;
    writeKey(this.#storage, OPTIONS_KEY, optionsToKeep(next));
    this.#paintRules();
  }

  /** Opens the Game Settings sheet with the chosen game's rules, laid out before it moves (UI-021). */
  openSettings(): void {
    this.#sounds.play("click");
    const rules = rulesFor(this.#game);
    this.#list.replaceChildren(...this.#rows3d(), ...rules.flatMap((rule) => this.#rows.get(rule.key) ?? []));
    this.#list.scrollTop = 0;
    this.#paintRules();
    void this.#settings.offsetHeight;
    this.#sheet.open();
  }

  /**
   * For Game Settings on the home screen: the chosen game's rules, as rows to lay out there, and editing begins (each
   * change is kept at once, as on the sheet; cancelEdit puts back the rules as they were).
   */
  editRows(): HTMLElement[] {
    this.#before ??= this.#options;
    this.#paintRules();
    return [...this.#rows3d(), ...rulesFor(this.#game).flatMap((rule) => this.#rows.get(rule.key) ?? [])];
  }

  /** The 3D table's row, for the games it plays. */
  #rows3d(): HTMLElement[] {
    return offers3d(this.#game) ? [this.#row3d] : [];
  }

  #pick3d(on: boolean): void {
    this.#sounds.play("click");
    set3d(this.#storage, on);
    if (on) this.#new3d.remove();
    this.#paintRules();
  }

  /** Save: the rules stay as changed. */
  endEdit(): void {
    this.#before = null;
  }

  /** Cancel: the rules go back to how they were when editing began. */
  cancelEdit(): void {
    if (this.#before === null) return;
    this.#options = this.#before;
    this.#before = null;
    writeKey(this.#storage, OPTIONS_KEY, optionsToKeep(this.#options));
    this.#paintRules();
  }

  #paintRules(): void {
    this.#group3d.paint(wants3d(this.#storage, this.#game) ? 1 : 0);
    for (const rule of rulesFor(this.#game)) {
      const name = this.#names.get(rule.key);
      if (name !== undefined) name.textContent = rule.label;
      this.#groups.get(rule.key)?.paint(rule.choices.findIndex(([value]) => value === this.#options[rule.key]));
    }
  }
}
