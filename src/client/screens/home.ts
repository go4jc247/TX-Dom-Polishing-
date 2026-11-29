// The first screen: a new game against bots, back to the stored game, or a room to play online (make one or join one
// by its code). The rules card picks the house rules for a new game. The rules and the player's name are kept.

import logo from "../../../assets/images/home-logo.png";
import type { Options } from "../../engine/t42/options.ts";
import { DEFAULT_OPTIONS, MARKS_TO_WIN_CHOICES, parseOptions } from "../../engine/t42/options.ts";
import { JOIN_CODE_LENGTH, JOIN_CODE_PATTERN, NAME_MAX } from "../../protocol/parse.ts";
import type { KeyValue } from "../net/local-store.ts";
import { button, el, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import type { Sounds } from "./sound.ts";
import "./home.css";

export interface HomeActions {
  newGame(options: Options): void; // solo game vs bots
  resume(): void; // back to the stored solo game
  create(name: string, options: Options): void; // online room
  join(code: string, name: string): void;
  cancel(): void; // gives up a create or join still waiting
}

const NAME_KEY = "tx42.name";
const OPTIONS_KEY = "tx42.options";

type Mode = "solo" | "online";
type Choice = readonly [unknown, string];

interface Rule {
  readonly key: keyof Options;
  readonly label: string;
  readonly choices: readonly Choice[];
}

const ON_OFF: readonly Choice[] = [
  [true, "On"],
  [false, "Off"],
];

const RULES: readonly Rule[] = [
  { key: "marksToWin", label: "Marks to win", choices: MARKS_TO_WIN_CHOICES.map((n) => [n, String(n)] as const) },
  { key: "callForDouble", label: "Call for the double", choices: ON_OFF },
  { key: "mustDeclareNello", label: "Nello only when bidding", choices: ON_OFF },
  { key: "nelloRestrictFirst", label: "Nello is 1 mark until a 42 bid", choices: ON_OFF },
  {
    key: "nelloDoubles",
    label: "Doubles in Nello",
    choices: [
      ["regular", "Regular"],
      ["ownSuit", "Own suit"],
      ["bidderPicks", "Bidder picks"],
    ],
  },
  {
    key: "doublesFollowMe",
    label: "Doubles follow me",
    choices: [
      ["on", "On"],
      ["off", "Off"],
      ["bidderPicks", "Bidder picks"],
    ],
  },
];

function readKey(storage: KeyValue, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeKey(storage: KeyValue, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Storage is off: the choice lasts as long as the page.
  }
}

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

/** The name trimmed, or null when it is empty or too long. */
function cleanName(text: string): string | null {
  const name = text.trim();
  return name.length > 0 && name.length <= NAME_MAX ? name : null;
}

interface RulesCardActions {
  go(options: Options): void;
}

/** The sheet of house rules, as chips; each change is kept at once. A layer (layers.ts) with a scrim. */
class RulesCard {
  readonly scrim = el("div", "scrim off");
  readonly sheet = el("div", "sheet off");
  readonly #go: HTMLButtonElement;
  readonly #chips = new Map<keyof Options, HTMLButtonElement[]>();
  readonly #storage: KeyValue;
  readonly #sounds: Sounds;
  readonly #layer: Layer;
  #options: Options;

  constructor(storage: KeyValue, sounds: Sounds, actions: RulesCardActions, layers: Layers) {
    this.#storage = storage;
    this.#sounds = sounds;
    this.#options = loadOptions(storage);
    this.#go = button("Start", "go", () => {
      sounds.play("click");
      actions.go(this.#options);
    });
    const back = button("Back", "plain", () => {
      sounds.play("click");
      this.close();
    });
    const list = el("div", "rules");
    for (const rule of RULES) list.append(this.#row(rule));
    const buttons = el("div", "pair");
    buttons.append(back, this.#go);
    this.sheet.append(el("div", "sheetHead", "Rules"), list, buttons);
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

  #row(rule: Rule): HTMLElement {
    const group = rule.choices.map(([value, label]) => button(label, "chip", () => this.#pick(rule.key, value)));
    this.#chips.set(rule.key, group);
    const chips = el("div", "chips");
    chips.append(...group);
    const row = el("div", "rule");
    row.append(el("div", "ruleName", rule.label), chips);
    return row;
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
    for (const rule of RULES) {
      const group = this.#chips.get(rule.key) ?? [];
      rule.choices.forEach(([value], i) => {
        const chip = group[i];
        if (chip !== undefined) paintChip(chip, this.#options[rule.key] === value);
      });
    }
  }
}

function paintChip(chip: HTMLButtonElement, on: boolean): void {
  chip.classList.toggle("blue", on);
  chip.classList.toggle("plain", !on);
  chip.setAttribute("aria-pressed", String(on));
}

function textField(className: string, placeholder: string, maxLength: number): HTMLInputElement {
  const input = el("input", `field ${className}`);
  input.type = "text";
  input.placeholder = placeholder;
  input.setAttribute("aria-label", placeholder);
  input.maxLength = maxLength;
  input.autocomplete = "off";
  input.spellcheck = false;
  return input;
}

export class HomeScreen {
  readonly #layer = el("div", "home off");
  readonly #main = el("div", "view");
  readonly #online = el("div", "view off");
  readonly #name = textField("name", "Your name", NAME_MAX);
  readonly #code = textField("code", "Code", JOIN_CODE_LENGTH);
  readonly #actions: HomeActions;
  readonly #storage: KeyValue;
  readonly #sounds: Sounds;
  readonly #resume: HTMLButtonElement;
  readonly #create: HTMLButtonElement;
  readonly #join: HTMLButtonElement;
  readonly #rules: RulesCard;
  #mode: Mode = "solo";
  /** A create or join was sent: its buttons wait for reset() or hide(). */
  #busy = false;

  constructor(root: HTMLElement, actions: HomeActions, storage: KeyValue, sounds: Sounds, layers: Layers) {
    this.#actions = actions;
    this.#storage = storage;
    this.#sounds = sounds;
    this.#resume = button("Resume", "blue", () => this.#tap(() => actions.resume()));
    this.#create = button("Create Game", "go", () => this.#openRules("online"));
    this.#join = button("Join", "blue", () => this.#joinTapped());
    this.#rules = new RulesCard(storage, sounds, { go: (o) => this.#go(o) }, layers);
    const img = el("img", "logo");
    img.src = logo;
    img.alt = "Texas Dominoes";
    const stage = el("div", "stage");
    stage.append(this.#main, this.#online);
    const body = el("div", "homeBody");
    body.append(img, stage);
    this.#buildMain();
    this.#buildOnline();
    this.#layer.append(body, this.#rules.scrim, this.#rules.sheet);
    root.append(this.#layer);
  }

  /** Makes it visible; the Resume button shows only if canResume. */
  show(canResume: boolean): void {
    shown(this.#resume, canResume);
    // Called on every change while an entry waits: once shown, the online form and its rules card stay as they are.
    if (!this.#layer.classList.contains("off")) return;
    this.#view(false);
    this.#rules.close();
    this.#busy = false;
    this.#refresh();
    // Settle the hidden layer's insides first, so only the layer itself fades in.
    void this.#layer.offsetHeight;
    shown(this.#layer, true);
  }

  hide(): void {
    shown(this.#layer, false);
    // A hidden screen leaves no layer open: the next press would only close it.
    this.#rules.close();
    this.reset();
  }

  /** Re-enables the buttons after a failed create/join (the app calls it when an error arrives). */
  reset(): void {
    this.#busy = false;
    this.#refresh();
  }

  #buildMain(): void {
    const newGame = button("New Game", "go", () => this.#openRules("solo"));
    const multiplayer = button("Multiplayer", "nello", () => this.#tap(() => this.#view(true)));
    this.#main.append(newGame, this.#resume, multiplayer);
  }

  #buildOnline(): void {
    this.#name.setAttribute("autocomplete", "nickname");
    this.#name.value = readKey(this.#storage, NAME_KEY) ?? "";
    this.#name.addEventListener("input", () => {
      writeKey(this.#storage, NAME_KEY, this.#name.value);
      this.#refresh();
    });
    this.#code.autocapitalize = "characters";
    this.#code.addEventListener("input", () => {
      const at = this.#code.selectionStart;
      this.#code.value = this.#code.value.toUpperCase();
      if (at !== null) this.#code.setSelectionRange(at, at);
      this.#refresh();
    });
    const joinRow = el("div", "pair");
    joinRow.append(this.#code, this.#join);
    const back = button("Back", "plain", () => this.#tap(() => this.#back()));
    this.#online.append(this.#name, this.#create, joinRow, back);
  }

  #tap(then: () => void): void {
    this.#sounds.play("click");
    then();
  }

  /** Back to the main buttons, giving up a create or join that is still waiting. */
  #back(): void {
    if (this.#busy) this.#actions.cancel();
    this.reset();
    this.#view(false);
  }

  #view(online: boolean): void {
    shown(this.#main, !online);
    shown(this.#online, online);
  }

  #refresh(): void {
    const named = cleanName(this.#name.value) !== null;
    this.#create.disabled = this.#busy || !named;
    this.#join.disabled = this.#busy || !named || !JOIN_CODE_PATTERN.test(this.#code.value.trim());
    // Only an online create waits on the server; a solo game can always start.
    this.#rules.lock(this.#busy && this.#mode === "online");
  }

  #openRules(mode: Mode): void {
    this.#sounds.play("click");
    this.#mode = mode;
    this.#refresh();
    this.#rules.open(mode === "solo" ? "Start" : "Create");
  }

  #go(options: Options): void {
    if (this.#mode === "solo") {
      this.#actions.newGame(options);
      return;
    }
    const name = cleanName(this.#name.value);
    if (name === null || this.#busy) return;
    this.#busy = true;
    this.#refresh();
    this.#actions.create(name, options);
  }

  #joinTapped(): void {
    this.#sounds.play("click");
    const name = cleanName(this.#name.value);
    const code = this.#code.value.trim().toUpperCase();
    if (name === null || !JOIN_CODE_PATTERN.test(code) || this.#busy) return;
    this.#busy = true;
    this.#refresh();
    this.#actions.join(code, name);
  }
}
