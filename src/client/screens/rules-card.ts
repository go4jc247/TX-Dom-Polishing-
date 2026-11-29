// The home screen's rules card: the house rules for a new game, as chips (ui/rules.ts names them). Each change is kept
// at once, so the next game starts with the same rules. A layer (layers.ts) with a scrim.

import type { Options } from "../../engine/t42/options.ts";
import { DEFAULT_OPTIONS, parseOptions } from "../../engine/t42/options.ts";
import type { KeyValue } from "../net/local-store.ts";
import { readKey, writeKey } from "../net/local-store.ts";
import type { Rule } from "../ui/rules.ts";
import { RULES } from "../ui/rules.ts";
import type { ChipGroup } from "./dom.ts";
import { button, chipGroup, el, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import type { Sounds } from "./sound.ts";

const OPTIONS_KEY = "tx42.options";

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
  go(options: Options): void;
}

export class RulesCard {
  readonly scrim = el("div", "scrim off");
  readonly sheet = el("div", "sheet off");
  readonly #go: HTMLButtonElement;
  readonly #groups = new Map<Rule, ChipGroup>();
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
    const group = chipGroup(
      rule.choices.map(([, label]) => label),
      (i) => this.#pick(rule.key, rule.choices[i]?.[0]),
    );
    this.#groups.set(rule, group);
    const row = el("div", "rule");
    row.append(el("div", "ruleName", rule.label), group.node);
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
    this.#groups.forEach((group, rule) =>
      group.paint(rule.choices.findIndex(([value]) => value === this.#options[rule.key])),
    );
  }
}
