// The home screen's rules card, for a new game or room: which game, as John's logos at the top, then the house rules
// as chips (ui/rules.ts names them). Each change is kept at once, so the next game starts as this one did. A layer
// (layers.ts) with a scrim.

import logoMoon from "../../../assets/images/logo-moon.png";
import logoT42 from "../../../assets/images/logo-t42.png";
import logoTn51 from "../../../assets/images/logo-tn51.png";
import type { GameId, Options } from "../../engine/games.ts";
import { DEFAULT_OPTIONS, parseOptions } from "../../engine/t42/options.ts";
import type { KeyValue } from "../net/local-store.ts";
import { readKey, writeKey } from "../net/local-store.ts";
import type { Rule } from "../ui/rules.ts";
import { everyRule, GAME_NAMES, GAMES_OFFERED, keptGame, rulesFor } from "../ui/rules.ts";
import type { ChipGroup } from "./dom.ts";
import { button, chipGroup, el, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import type { Sounds } from "./sound.ts";

const OPTIONS_KEY = "tx42.options";
const GAME_KEY = "tx42.game";

/** Each game's logo. */
const LOGOS: { readonly [Id in GameId]: string } = { t42: logoT42, tn51: logoTn51, moon: logoMoon };

function loadOptions(storage: KeyValue): Options {
  const text = readKey(storage, OPTIONS_KEY);
  if (text === null) return DEFAULT_OPTIONS;
  try {
    const parsed = parseOptions(JSON.parse(text));
    return typeof parsed === "string" ? DEFAULT_OPTIONS : parsed;
  } catch {
    return DEFAULT_OPTIONS;
  }
}

export interface RulesCardActions {
  go(game: GameId, options: Options): void;
}

export class RulesCard {
  readonly scrim = el("div", "scrim off");
  readonly sheet = el("div", "sheet off");
  readonly #go: HTMLButtonElement;
  readonly #games: ChipGroup;
  readonly #groups = new Map<keyof Options, ChipGroup>();
  /** Each rule's name, which carries the game's numbers. */
  readonly #names = new Map<keyof Options, HTMLElement>();
  /** Each rule's row: a game shows only its own rules. */
  readonly #rows = new Map<keyof Options, HTMLElement>();
  readonly #storage: KeyValue;
  readonly #sounds: Sounds;
  readonly #layer: Layer;
  #game: GameId;
  #options: Options;

  constructor(storage: KeyValue, sounds: Sounds, actions: RulesCardActions, layers: Layers) {
    this.#storage = storage;
    this.#sounds = sounds;
    this.#game = keptGame(readKey(storage, GAME_KEY));
    this.#options = loadOptions(storage);
    this.#go = button("Start", "go", () => {
      sounds.play("click");
      actions.go(this.#game, this.#options);
    });
    const back = button("Back", "plain", () => {
      sounds.play("click");
      this.close();
    });
    this.#games = this.#gameRow();
    const list = el("div", "rules");
    for (const rule of everyRule()) list.append(this.#row(rule));
    const buttons = el("div", "pair");
    buttons.append(back, this.#go);
    this.sheet.append(this.#games.node, el("div", "sheetHead", "Rules"), list, buttons);
    this.#paint();
    this.#layer = layers.add({
      parts: [this.sheet],
      dismissable: true,
      modal: true,
      show: (open) => {
        shown(this.scrim, open);
        shown(this.sheet, open);
      },
    });
  }

  open(goLabel: string): void {
    this.#go.textContent = goLabel;
    this.#layer.open();
  }

  close(): void {
    this.#layer.close();
  }

  lock(locked: boolean): void {
    this.#go.disabled = locked;
  }

  /** A logo button for each game; the logo is the button's whole face, named for screen readers by its alt text. */
  #gameRow(): ChipGroup {
    const group = chipGroup(
      GAMES_OFFERED.map((game) => GAME_NAMES[game]),
      (i) => this.#pickGame(GAMES_OFFERED[i]),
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

  #row(rule: Rule): HTMLElement {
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
    return row;
  }

  #pickGame(game: GameId | undefined): void {
    this.#sounds.play("click");
    if (game === undefined) return;
    this.#game = game;
    writeKey(this.#storage, GAME_KEY, game);
    this.#paint();
  }

  #pick(key: keyof Options, value: unknown): void {
    this.#sounds.play("click");
    const next = parseOptions({ ...this.#options, [key]: value });
    if (typeof next === "string") return;
    this.#options = next;
    writeKey(this.#storage, OPTIONS_KEY, JSON.stringify(next));
    this.#paint();
  }

  #paint(): void {
    this.#games.paint(GAMES_OFFERED.indexOf(this.#game));
    // A rule the game doesn't have keeps its room at the end of the list, hidden, so the card keeps its size.
    const keys = new Set(rulesFor(this.#game).map((rule) => rule.key));
    for (const [key, row] of this.#rows) {
      shown(row, keys.has(key));
      row.style.order = keys.has(key) ? "" : "1";
    }
    for (const rule of rulesFor(this.#game)) {
      const name = this.#names.get(rule.key);
      if (name !== undefined) name.textContent = rule.label;
      this.#groups.get(rule.key)?.paint(rule.choices.findIndex(([value]) => value === this.#options[rule.key]));
    }
  }
}
