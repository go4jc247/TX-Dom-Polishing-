// The house rules as the screens name them: each option's label and its choices' names. The rules card on the home
// screen offers them as chips; the in-game settings sheet lists the game's own rules, read-only.

import type { Options } from "../../engine/t42/options.ts";
import { MARKS_TO_WIN_CHOICES } from "../../engine/t42/options.ts";

export type Choice = readonly [unknown, string];

export interface Rule {
  readonly key: keyof Options;
  readonly label: string;
  readonly choices: readonly Choice[];
}

const ON_OFF: readonly Choice[] = [
  [true, "On"],
  [false, "Off"],
];

export const RULES: readonly Rule[] = [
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

export interface RuleLine {
  readonly label: string;
  readonly value: string;
}

/** Each rule a game is played with, by name, in the rules card's order. */
export function ruleLines(options: Options): RuleLine[] {
  return RULES.map((rule) => ({
    label: rule.label,
    value: rule.choices.find(([value]) => value === options[rule.key])?.[1] ?? String(options[rule.key]),
  }));
}
